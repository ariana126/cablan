import { d, Interaction, Question, Task } from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { LastResponse, PostRequest, Send } from '@serenity-js/rest';
import { LetTimePass } from '../common/clock';
import { taskDependingOn } from '../common/task-depending-on';
import { performAsTheSystemAdmin } from '../common/observer';
import { withLatinDigits } from '../common/persian-digits';
import {
  approvalStatusFor,
  approveDailyBomAsAPrecondition,
  focusOnTheDailyBom,
  rejectDailyBomAsAPrecondition,
  thatDailyBom,
} from '../bom-analyzing/daily-bom-approval';
import {
  freshMaterialInComponent,
  freshProductDetails,
  NewProductDetails,
  theLastRegisteredProduct,
  theProductRegisteredWithName,
} from './product-details';
import {
  productPathOf,
  RegisterProductAndRememberIt,
  RegisterProductUnlessRegistered,
} from './register-product';
import { RegisterLegacyStandardBomAndRememberIt } from './register-standard-bom';
import { RegisterDailyBomOnStandardBom } from './record-dependencies';
import { theLastRegisteredBom } from './bom-details';
import { NoteTheProduct } from './similar-product';
import {
  folderIdAt,
  read,
  readFolders,
  Reader,
} from './product-folder-records';
import { ProductSummary } from './view-product-list';
import { StandardBomSummary } from './view-standard-bom-list';

/**
 * Issue #142 — «انتقال برند به نام محصول» (brand-in-product-name.feature): a standard BOM's brand
 * stops being its own property and becomes the end of its product's name, carried over once for the
 * data that predates the change. The design's rules (`docs/superpowers/specs/2026-11-29-brand-in-
 * product-name-design.md`): one brand → the product renamed `name + ' ' + brand`, code and folder
 * kept; several brands → one product per brand in the same folder with the same composition, every
 * product of the split given a temporary code TMP-B1, TMP-B2, … (the product's own row keeps the
 * first brand); case-only different brands, or a new name already taken under the same parent, → a
 * trailing « *»; daily BOMs keep their review and show the new product's full name; orders keep
 * their MI codes.
 *
 * API throughout — no scenario is the browser's: the When is the one-time carry-over and every Then
 * is a fact. The pre-carry-over state can't be reached through the public API any more, so it goes
 * through the test stack's own endpoints (the plan's pinned contract):
 * `POST testing/standard-boms/legacy-standard-boms` (the body of `POST standard-boms` plus
 * `brand`) → 201 `{ id }`, and `POST testing/products/brand-backfill` → 204, which runs the
 * carry-over migration's own SQL. Everything here is performed as the System Admin.
 */

const ONE_MINUTE = 60_000;

// ---------------------------------------------------------------------------------------------
// Preconditions

/** One standard BOM as it stood before the carry-over: its MI code and brand. */
export interface LegacyStandardBom {
  miCode: string;
  brand: string;
}

/** The legacy standard BOMs of `product`, in the order given, **a minute apart**: the carry-over
 * orders a product's brands by their first standard BOM's registration time, and the clock is
 * frozen, so «… و سپس …» is made true by the clock. */
const RegisterLegacyStandardBomsOf = (
  product: { id: string; name: string },
  standardBoms: LegacyStandardBom[],
): Task =>
  Task.where(
    d`#actor registers standard BOMs ${standardBoms} for "${product.name}", as before the brand carry-over`,
    ...standardBoms.flatMap(({ miCode, brand }, index) => [
      ...(index === 0 ? [] : [LetTimePass(ONE_MINUTE)]),
      RegisterLegacyStandardBomAndRememberIt(product, miCode, brand),
      Ensure.that(LastResponse.status(), equals(201)),
    ]),
  );

/** The same, for the product registered (or found) under `productName` in this scenario. */
const RegisterLegacyStandardBomsForProductNamed = (
  productName: string,
  standardBoms: LegacyStandardBom[],
): Task =>
  taskDependingOn(
    `#actor registers legacy standard BOMs for "${productName}"`,
    Question.about(`product "${productName}"`, () =>
      theProductRegisteredWithName(productName),
    ),
    (product) => [RegisterLegacyStandardBomsOf(product, standardBoms)],
  );

/**
 * «اینکه پیش از انتقال برند، آنالیز(های) استاندارد «…» با برند «…» … برای محصول «…» (با کد «…») (در
 * ریشه درخت) ثبت شده باشد/باشند» — the product unless registered (at the root, with the code if the
 * step names one, a fresh composition), then its standard BOMs as before the carry-over.
 */
export const RegisterLegacyStandardBomsForProduct = (
  productName: string,
  standardBoms: LegacyStandardBom[],
  code?: string,
): Task =>
  Task.where(
    d`#actor registers standard BOMs ${standardBoms} for product "${productName}", as before the brand carry-over`,
    RegisterProductUnlessRegistered(
      freshProductDetails(
        code === undefined
          ? { name: productName }
          : { name: productName, code },
      ),
    ),
    RegisterLegacyStandardBomsForProductNamed(productName, standardBoms),
  );

/** «و آنالیز استاندارد «…» با برند «…» و سپس … برای آن ثبت شده باشند» — for the product the
 * previous step registered. */
export const RegisterLegacyStandardBomsForThatProduct = (
  standardBoms: LegacyStandardBom[],
): Task =>
  taskDependingOn(
    '#actor registers legacy standard BOMs for that product',
    Question.about('that product', () => theLastRegisteredProduct()),
    (product) => [RegisterLegacyStandardBomsOf(product, standardBoms)],
  );

/**
 * A product registered before the carry-over that a later fact compares with how it stood: it is
 * registered (as an ordinary product — the product tree predates issue #142) and then noted, so
 * «محصول «…» (با کد «…») بدون تغییر …» can tell whether the carry-over touched it.
 */
const RegisterAndNoteAProduct = (details: NewProductDetails): Task =>
  Task.where(
    d`#actor registers product "${details.name}" before the brand carry-over and notes it`,
    RegisterProductAndRememberIt(details),
    Ensure.that(LastResponse.status(), equals(201)),
    NoteTheProduct(productPathOf(details)),
  );

/** «اینکه پیش از انتقال برند، محصول «…» (با کد «…») بدون آنالیز استاندارد (در ریشه درخت) ثبت شده
 * باشد» — at the root, a fresh composition, noted. */
export const RegisterProductWithoutStandardBom = (
  name: string,
  code?: string,
): Task =>
  RegisterAndNoteAProduct(
    freshProductDetails(code === undefined ? { name } : { name, code }),
  );

/** «اینکه پیش از انتقال برند، محصول «…» با کد «…» با جز «…» از مواد اولیه «…» در پوشه «…» ثبت شده
 * باشد» — the folder made true first, the component and material registered with it. */
export const RegisterProductInFolder = (
  name: string,
  code: string,
  componentName: string,
  materialName: string,
  folder: string,
): Task =>
  Task.where(
    d`#actor registers product "${name}" (${code}) in folder "${folder}" before the brand carry-over`,
    RegisterProductAndRememberIt(
      freshProductDetails({
        name,
        code,
        folder,
        components: [
          {
            name: componentName,
            materials: [freshMaterialInComponent({ name: materialName })],
          },
        ],
      }),
    ),
    Ensure.that(LastResponse.status(), equals(201)),
  );

// ---------------------------------------------------------------------------------------------
// The daily BOMs registered before the carry-over

const REVIEWER = 'مصطفی';
const ROUTINE_REJECTION_REASON = 'نمونه با استاندارد مطابقت ندارد';

/** One row of «آنالیزهای روزانه زیر ثبت شده باشند:». */
export interface DailyBomRow {
  orderNumber: string;
  miCode: string;
  status: string;
}

const dailyBomIds = new Map<string, string>();
const keyOf = (orderNumber: string, miCode: string): string =>
  `${orderNumber}|${withLatinDigits(miCode)}`;

/** Before every scenario: no daily BOM of an earlier one is taken for this one's. */
export const forgetTheDailyBoms = (): void => {
  dailyBomIds.clear();
};

/**
 * «آنالیزهای روزانه زیر ثبت شده باشند:» — each row a daily BOM registered by the System Admin on
 * the order and the standard BOM it names (the order defined or extended first, as every daily-BOM
 * precondition does), then reviewed by مصطفی into the row's status. Remembered by order number and
 * MI code — one order holds both — for the facts after the carry-over.
 */
export const registerReviewedDailyBoms = async (
  rows: DailyBomRow[],
): Promise<void> => {
  dailyBomIds.clear();
  for (const row of rows) {
    await performAsTheSystemAdmin(
      RegisterDailyBomOnStandardBom(row.orderNumber, row.miCode),
    );
    const bom = theLastRegisteredBom();
    dailyBomIds.set(keyOf(row.orderNumber, row.miCode), bom.id);
    focusOnTheDailyBom({ id: bom.id, orderNumber: row.orderNumber });
    switch (approvalStatusFor(row.status)) {
      case 'approved':
        await approveDailyBomAsAPrecondition(thatDailyBom(), REVIEWER);
        break;
      case 'rejected':
        await rejectDailyBomAsAPrecondition(
          thatDailyBom(),
          REVIEWER,
          ROUTINE_REJECTION_REASON,
        );
        break;
      default:
        break;
    }
  }
};

// ---------------------------------------------------------------------------------------------
// The carry-over

/** «وقتی برند آنالیزهای استاندارد به نام محصولات منتقل می شود» */
export const CarryTheBrandsOverIntoProductNames = (): Task =>
  Task.where(
    '#actor carries the standard BOMs’ brands over into the product names',
    Send.a(PostRequest.to('testing/products/brand-backfill')),
    Ensure.that(LastResponse.status(), equals(204)),
  );

// ---------------------------------------------------------------------------------------------
// Facts — read over the API by the actor performing them (the System Admin)

const readProducts = (actor: Reader): Promise<ProductSummary[]> =>
  read<ProductSummary[]>(actor, 'products');

const ensuring = async <T>(
  actor: Reader,
  description: string,
  actual: T,
  expected: T,
): Promise<void> =>
  Ensure.that(
    Question.about(description, () => actual),
    equals(expected),
  ).performAs(actor);

const productsWithFullName = (
  products: ProductSummary[],
  fullName: string,
): ProductSummary[] =>
  products.filter((product) => product.fullName.trim() === fullName.trim());

/** «محصول «…» با کد «…» در سیستم ثبت شده باشد» — one product of that full name, with that code. */
export const EnsureProductIsRegisteredWithCode = (
  fullName: string,
  code: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures product "${fullName}" is registered with code "${code}"`,
    async (actor) => {
      await ensuring(
        actor,
        d`the codes of the products named "${fullName}"`,
        productsWithFullName(await readProducts(actor), fullName).map(
          (product) => product.code,
        ),
        [code],
      );
    },
  );

/** «فقط یک محصول «…» در سیستم ثبت شده باشد» */
export const EnsureExactlyOneProductIsNamed = (fullName: string): Interaction =>
  Interaction.where(
    d`#actor ensures exactly one product is named "${fullName}"`,
    async (actor) => {
      await ensuring(
        actor,
        d`the number of products named "${fullName}"`,
        productsWithFullName(await readProducts(actor), fullName).length,
        1,
      );
    },
  );

/** «نام هیچ محصولی با ستاره علامت نخورده باشد» */
export const EnsureNoProductNameIsStarred = (): Interaction =>
  Interaction.where(
    '#actor ensures no product name is marked with a star',
    async (actor) => {
      await ensuring(
        actor,
        'the products whose name ends in a star',
        (await readProducts(actor))
          .filter(
            (product) =>
              product.name.trim().endsWith('*') ||
              product.fullName.trim().endsWith('*'),
          )
          .map((product) => product.fullName),
        [],
      );
    },
  );

/**
 * «محصول «…» دیگر در سیستم ثبت نشده باشد» — no product goes by that name any more, neither as its
 * own name (a product split in a folder keeps its folder, so its full name never equalled the bare
 * name) nor as its full name.
 */
export const EnsureNoProductIsNamed = (name: string): Interaction =>
  Interaction.where(
    d`#actor ensures no product is named "${name}"`,
    async (actor) => {
      await ensuring(
        actor,
        d`the products named "${name}"`,
        (await readProducts(actor))
          .filter(
            (product) =>
              product.name.trim() === name.trim() ||
              product.fullName.trim() === name.trim(),
          )
          .map((product) => product.fullName),
        [],
      );
    },
  );

/** A product's composition as the Gherkin writes it: «جز: مواد اولیه، مواد اولیه», components
 * joined by «؛ ». */
const compositionOf = (product: ProductSummary): string =>
  product.components
    .map(
      (component) =>
        `${component.name}: ${component.materials
          .map((material) => material.name)
          .join('، ')}`,
    )
    .join('؛ ');

/** One row of «محصولات زیر در پوشه «…» ثبت شده باشند». */
export interface ProductInFolderRow {
  name: string;
  code: string;
  composition: string;
  miCode: string;
}

/**
 * «محصولات زیر در پوشه «…» ثبت شده باشند» — for every row, exactly one product of that own name in
 * that folder, with that code and composition, and the row's standard BOM pointing at it.
 */
export const EnsureTheProductsInFolderAre = (
  folderPath: string,
  rows: ProductInFolderRow[],
): Interaction =>
  Interaction.where(
    d`#actor ensures the products in folder "${folderPath}" are ${rows}`,
    async (actor) => {
      const folderId = folderIdAt(await readFolders(actor), folderPath);
      if (folderId === undefined) {
        throw new Error(`No folder "${folderPath}" is registered.`);
      }
      const products = await readProducts(actor);
      const standardBoms = await read<StandardBomSummary[]>(
        actor,
        'standard-boms',
      );
      const shown = rows.map((row) => {
        const matches = products.filter(
          (product) =>
            (product.folderId ?? null) === folderId &&
            product.name.trim() === row.name.trim(),
        );
        const product = matches.length === 1 ? matches[0] : undefined;
        const standardBom = standardBoms.find(
          (candidate) =>
            withLatinDigits(candidate.miCode) === withLatinDigits(row.miCode),
        );
        return {
          name: row.name,
          found: matches.length,
          code: product?.code ?? null,
          composition: product ? compositionOf(product) : null,
          miCode:
            product && standardBom?.productId === product.id
              ? row.miCode
              : `(standard BOM "${row.miCode}" points at ${standardBom?.productId ?? 'nothing'})`,
        };
      });
      await ensuring(
        actor,
        d`the products in folder "${folderPath}"`,
        shown,
        rows.map((row) => ({
          name: row.name,
          found: 1,
          code: row.code,
          composition: row.composition,
          miCode: row.miCode,
        })),
      );
    },
  );

/** One row of «آنالیزهای روزانه زیر در سیستم ثبت شده باشند». */
export interface DailyBomAfterTheCarryOverRow {
  orderNumber: string;
  miCode: string;
  productName: string;
  status: string;
}

interface DailyBomDetail {
  orderNumber: string;
  standardBomMiCode: string;
  productName: string;
  approvalStatus: string;
}

/**
 * «آنالیزهای روزانه زیر در سیستم ثبت شده باشند» — each daily BOM the precondition registered
 * (found by its order number and MI code), read with `GET boms/:id`: still that order and MI code,
 * now naming the row's product, and still in the row's approval status.
 */
export const EnsureTheDailyBomsAre = (
  rows: DailyBomAfterTheCarryOverRow[],
): Interaction =>
  Interaction.where(
    d`#actor ensures the daily BOMs are ${rows}`,
    async (actor) => {
      const shown = [];
      for (const row of rows) {
        const id = dailyBomIds.get(keyOf(row.orderNumber, row.miCode));
        if (!id) {
          throw new Error(
            `No daily BOM of order "${row.orderNumber}" on MI code "${row.miCode}" was registered ` +
              'by a precondition of this scenario.',
          );
        }
        const bom = await read<DailyBomDetail>(actor, `boms/${id}`);
        shown.push({
          orderNumber: bom.orderNumber,
          miCode: withLatinDigits(bom.standardBomMiCode),
          productName: bom.productName,
          approvalStatus: bom.approvalStatus,
        });
      }
      await ensuring(
        actor,
        'the daily BOMs registered before the carry-over',
        shown,
        rows.map((row) => ({
          orderNumber: row.orderNumber,
          miCode: withLatinDigits(row.miCode),
          productName: row.productName,
          approvalStatus: approvalStatusFor(row.status),
        })),
      );
    },
  );
