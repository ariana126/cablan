import { d, Interaction, Question, Task } from '@serenity-js/core';
import { Ensure, endsWith, equals, includes } from '@serenity-js/assertions';
import { LastResponse } from '@serenity-js/rest';
import { Text } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import {
  EnsureProblemDetail,
  EnsureValidationErrorFor,
  ProblemDetailBody,
} from '../common/problem-detail';
import { lastRefusalDoor } from '../common/refusal-door-context';
import { ProductsPage } from '../ui/products-page';
import {
  freshProductDetails,
  theLastRegisteredProduct,
} from './product-details';
import {
  codesOf,
  ownNameOf,
  parentPathOf,
  sameTreeText,
  segmentsOf,
} from './product-path';
import {
  ensureFolderPath,
  folderAt,
  folderIdAt,
  ProductFolderSummary,
  read,
  Reader,
  readFolders,
} from './product-folder-records';
import { RegisterProductUnlessRegistered } from './register-product';
import { ProductSummary } from './view-product-list';
import { StandardBomSummary } from './view-standard-bom-list';

export {
  RegisterFolderAt,
  RegisterFolderIn,
  RegisterFolderPath,
} from './product-folder-records';

/**
 * product-tree.feature over the API: placing products as preconditions, noting the tree before an
 * attempt, and every fact the feature states about it. Every task here is meant to be performed by
 * یاشار (`common/observer.ts#performAsTheSystemAdmin`) or, for facts, by an observer other than the
 * actor (`#performAsAnObserverOtherThanTheActor`) — never by the actor under test, whose last
 * response a following «پیغام خطای …» still judges.
 */

export const readProducts = (actor: Reader): Promise<ProductSummary[]> =>
  read<ProductSummary[]>(actor, 'products');

/** The product at `path` (its folder's path, then its own name), or `undefined`. */
export const productAt = (
  products: ProductSummary[],
  folders: ProductFolderSummary[],
  path: string,
): ProductSummary | undefined => {
  const folderId = folderIdAt(folders, parentPathOf(path));
  if (folderId === undefined) {
    return undefined;
  }
  return products.find(
    (product) =>
      (product.folderId ?? null) === folderId &&
      product.name === ownNameOf(path),
  );
};

export const theProductAt = async (
  actor: Reader,
  path: string,
): Promise<ProductSummary> => {
  const product = productAt(
    await readProducts(actor),
    await readFolders(actor),
    path,
  );
  if (!product) {
    throw new Error(`No product is registered at "${path}".`);
  }
  return product;
};

// ---------------------------------------------------------------------------------------------
// What the scenario noted

interface TheTree {
  folders: ProductFolderSummary[];
  products: ProductSummary[];
}

let treeBeforeTheAttempt: TheTree | undefined;
const productsNoted = new Map<string, ProductSummary>();
/** «آن محصول» / «کد کامل آن …» — the product the last fact found, or the last action targeted. */
let productOfTheScenario: string | undefined;

/** Run before every scenario: nothing noted outlives it. */
export const forgetTheProductTreeNotes = (): void => {
  treeBeforeTheAttempt = undefined;
  productsNoted.clear();
  productOfTheScenario = undefined;
};

const theTreeNotedBeforeTheAttempt = (): TheTree => {
  if (!treeBeforeTheAttempt) {
    throw new Error(
      'The product tree was not noted before the attempt this step judges — expected the ' +
        "attempt's step to note it first.",
    );
  }
  return treeBeforeTheAttempt;
};

export const theFoldersNotedBeforeTheAttempt = (): ProductFolderSummary[] =>
  theTreeNotedBeforeTheAttempt().folders;

/** Every folder and product as they stand — what «… ثبت نشده باشد» compares with. */
export const NoteTheProductTree = (): Interaction =>
  Interaction.where('#actor notes the product tree', async (actor) => {
    treeBeforeTheAttempt = {
      folders: await readFolders(actor),
      products: await readProducts(actor),
    };
  });

/** The product at `path` as it stands — what «محصول … تغییر نکرده باشد» compares with — and the
 * product «آن محصول» means from here on. */
export const NoteTheTreeProduct = (path: string): Interaction =>
  Interaction.where(d`#actor notes product "${path}"`, async (actor) => {
    const product = await theProductAt(actor, path);
    productsNoted.set(path, product);
    productOfTheScenario = product.id;
  });

// ---------------------------------------------------------------------------------------------
// Preconditions

export const PlaceProductInTheTree = {
  /** «… محصول «X» (با کد «C») در پوشه «A › B» ثبت شده باشد» — the folders too, unless they are
   * there; a fresh composition and, when none is stated, a fresh code. */
  in: (folderPath: string, name: string, code?: string): Task =>
    RegisterProductUnlessRegistered(
      freshProductDetails({
        name,
        folder: folderPath,
        ...(code === undefined ? {} : { code }),
      }),
    ),

  /** «… محصولی با نام دستی «X» در پوشه «A › B» ثبت شده باشد» (issue #141) — as `in`, manually
   * named: its full name is «X», and it is named by the path «A › B › X» from here on. */
  manuallyNamed: (folderPath: string, name: string): Task =>
    RegisterProductUnlessRegistered(
      freshProductDetails({ name, folder: folderPath, naming: 'manual' }),
    ),

  /** The same, with the product named by its full path. */
  atPath: (path: string, code?: string): Task =>
    PlaceProductInTheTree.in(parentPathOf(path), ownNameOf(path), code),

  /** «… محصول «A › B › X» با کد کامل «1/2/3» …» — each folder of the path with its code, the
   * product with the last one. */
  atPathWithFullCode: (path: string, fullCode: string): Task => {
    const codes = codesOf(fullCode);
    const segments = segmentsOf(path);
    if (codes.length !== segments.length) {
      throw new Error(
        `"${path}" has ${segments.length} names but full code "${fullCode}" has ${codes.length} codes.`,
      );
    }
    return Task.where(
      d`#actor makes sure product "${path}" is registered with full code "${fullCode}"`,
      Interaction.where(
        d`#actor makes sure the folders of "${path}" carry their codes`,
        async (actor) => {
          await ensureFolderPath(actor, segments.slice(0, -1), codes);
        },
      ),
      PlaceProductInTheTree.atPath(path, codes[codes.length - 1]),
    );
  },
};

/** «… محصولات «X» با کد «C» و «Y» با کد «D» در ریشه درخت باشند» */
export const RegisterProductsAtTheRoot = (
  products: Array<{ name: string; code: string }>,
): Task =>
  Task.where(
    d`#actor makes sure products ${products} are at the root`,
    ...products.map(({ name, code }) =>
      PlaceProductInTheTree.in('', name, code),
    ),
  );

/** «برای آن محصول هیچ آنالیز استانداردی ثبت نشده باشد» — checked, not arranged. */
export const EnsureProductHasNoStandardBomInTheTree = (): Interaction =>
  Interaction.where(
    '#actor ensures that product has no standard BOM',
    async (actor) => {
      const product = theLastRegisteredProduct();
      const standardBoms = await read<StandardBomSummary[]>(
        actor,
        'standard-boms',
      );
      await Ensure.that(
        standardBoms.filter(
          (standardBom) => standardBom.productId === product.id,
        ).length,
        equals(0),
      ).performAs(actor);
    },
  );

// ---------------------------------------------------------------------------------------------
// Facts about products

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

/** «نام کامل محصول «…» باشد» — exactly one product has that full name; it is «آن» from here on. */
export const EnsureThereIsAProductWithFullName = (
  fullName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures a product's full name is "${fullName}"`,
    async (actor) => {
      const matches = (await readProducts(actor)).filter((product) =>
        sameTreeText(product.fullName, fullName),
      );
      await ensuring(
        actor,
        d`the number of products with full name "${fullName}"`,
        matches.length,
        1,
      );
      productOfTheScenario = matches[0].id;
    },
  );

const theProductOfTheScenario = async (
  actor: Reader,
): Promise<ProductSummary> => {
  if (!productOfTheScenario) {
    throw new Error(
      'No product of this scenario was found or noted yet — expected a preceding «نام کامل ' +
        'محصول …» or an action on a product.',
    );
  }
  const id = productOfTheScenario;
  const product = (await readProducts(actor)).find(
    (candidate) => candidate.id === id,
  );
  if (!product) {
    throw new Error(`The product of this scenario (${id}) is gone.`);
  }
  return product;
};

/** «کد کامل آن «…» باشد» */
export const EnsureTheProductOfTheScenarioHasFullCode = (
  fullCode: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures that product's full code is "${fullCode}"`,
    async (actor) => {
      const product = await theProductOfTheScenario(actor);
      await ensuring(actor, 'its full code', product.fullCode, fullCode);
    },
  );

/** «کد کامل آن محصول با کد «…» تمام شود» — its own code is that, and its full code ends in it. */
export const EnsureTheProductOfTheScenarioEndsWithCode = (
  code: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures that product's full code ends with code "${code}"`,
    async (actor) => {
      const product = await theProductOfTheScenario(actor);
      await ensuring(actor, 'its own code', product.code, code);
      await Ensure.that(product.fullCode, endsWith(`/${code}`)).performAs(
        actor,
      );
    },
  );

/** «کد کامل محصول «A › B › X» «…» باشد» */
export const EnsureProductFullCodeIs = (
  path: string,
  fullCode: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures the full code of product "${path}" is "${fullCode}"`,
    async (actor) => {
      const product = await theProductAt(actor, path);
      await ensuring(
        actor,
        d`the full code of "${path}"`,
        product.fullCode,
        fullCode,
      );
    },
  );

/** «محصول «X» با کد «C» در ریشه درخت باشد» */
export const EnsureProductIsAtTheRootWithCode = (
  name: string,
  code: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures product "${name}" is at the root with code "${code}"`,
    async (actor) => {
      const product = (await readProducts(actor)).find(
        (candidate) => candidate.name === name,
      );
      await ensuring(
        actor,
        d`product "${name}"`,
        product && {
          name: product.name,
          folderId: product.folderId,
          code: product.code,
          fullName: product.fullName,
          fullCode: product.fullCode,
        },
        { name, folderId: null, code, fullName: name, fullCode: code },
      );
    },
  );

/** «محصول «…» تغییر نکرده باشد» — under its id, exactly as noted before the attempt. */
export const EnsureTreeProductIsUnchangedSinceNoted = (
  path: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures product "${path}" is unchanged`,
    async (actor) => {
      const noted = productsNoted.get(path);
      if (!noted) {
        throw new Error(
          `Product "${path}" was not noted before the attempt this step judges — expected the ` +
            "attempt's step to note it first.",
        );
      }
      const now = (await readProducts(actor)).find(
        (product) => product.id === noted.id,
      );
      await ensuring<ProductSummary | undefined>(
        actor,
        d`product "${path}" (${noted.id})`,
        now,
        noted,
      );
    },
  );

/** «محصول «A › X» همچنان در سیستم ثبت شده باشد» — the product noted before the attempt is still
 * the one at that path: neither moved nor deleted. */
export const EnsureTreeProductIsStillAt = (path: string): Interaction =>
  Interaction.where(
    d`#actor ensures product "${path}" is still registered there`,
    async (actor) => {
      const noted = productsNoted.get(path);
      if (!noted) {
        throw new Error(
          `Product "${path}" was not noted before the attempt this step judges — expected the ` +
            "attempt's step to note it first.",
        );
      }
      const now = productAt(
        await readProducts(actor),
        await readFolders(actor),
        path,
      );
      await ensuring(
        actor,
        d`the id of the product at "${path}"`,
        now?.id,
        noted.id,
      );
    },
  );

/** «محصول/هیچ محصول جدیدی/دیگری ثبت نشده باشد» — no product the tree did not hold before. */
export const EnsureNoNewProductWasRegistered = (): Interaction =>
  Interaction.where(
    '#actor ensures no new product was registered',
    async (actor) => {
      const before = new Set(
        theTreeNotedBeforeTheAttempt().products.map((product) => product.id),
      );
      await ensuring(
        actor,
        'the products registered since the attempt',
        (await readProducts(actor))
          .filter((product) => !before.has(product.id))
          .map((product) => product.fullName),
        [],
      );
    },
  );

/** «محصول «X» ثبت نشده باشد» — no product named X the tree did not hold before. */
export const EnsureNoNewProductNamedWasRegistered = (
  name: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures no new product "${name}" was registered`,
    async (actor) => {
      const before = new Set(
        theTreeNotedBeforeTheAttempt().products.map((product) => product.id),
      );
      await ensuring(
        actor,
        d`the products named "${name}" registered since the attempt`,
        (await readProducts(actor))
          .filter((product) => !before.has(product.id))
          .filter((product) => product.name === name)
          .map((product) => product.fullName),
        [],
      );
    },
  );

/** «محصول «X» دیگری ثبت نشده باشد» (issue #141) — no product the tree did not hold before has X as
 * its own name or as its full name: a manual attempt's X is both. */
export const EnsureNoOtherProductNamedWasRegistered = (
  name: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures no other product "${name}" was registered`,
    async (actor) => {
      const before = new Set(
        theTreeNotedBeforeTheAttempt().products.map((product) => product.id),
      );
      await ensuring(
        actor,
        d`the products named "${name}" registered since the attempt`,
        (await readProducts(actor))
          .filter((product) => !before.has(product.id))
          .filter(
            (product) =>
              sameTreeText(product.name, name) ||
              sameTreeText(product.fullName, name),
          )
          .map((product) => product.fullName),
        [],
      );
    },
  );

/** «نام کامل محصول «A › B › X» (همچنان) «…» باشد» (issue #141) — the product filed in «A › B» under
 * its own name X has that full name, whatever its path's names say. */
export const EnsureTheFullNameOfProductAt = (
  path: string,
  fullName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures the full name of product "${path}" is "${fullName}"`,
    async (actor) => {
      const product = await theProductAt(actor, path);
      productOfTheScenario = product.id;
      await ensuring(
        actor,
        d`the full name of "${path}"`,
        product.fullName,
        fullName,
      );
    },
  );

/** «محصول «…» بر اساس مسیر نام گذاری شده باشد» (issue #141) */
export const EnsureProductAtIsPathNamed = (path: string): Interaction =>
  Interaction.where(
    d`#actor ensures product "${path}" is named by its path`,
    async (actor) => {
      const product = await theProductAt(actor, path);
      await ensuring(actor, d`how "${path}" is named`, product.naming, 'path');
    },
  );

// ---------------------------------------------------------------------------------------------
// Facts about folders

/** «پوشه «A › B» (با کد «C») در سیستم ثبت شده باشد» — the outcome reading. */
export const EnsureFolderIsRegistered = (
  path: string,
  code?: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures folder "${path}" is registered`,
    async (actor) => {
      const folder = folderAt(await readFolders(actor), path);
      await ensuring(
        actor,
        d`folder "${path}"`,
        folder === undefined
          ? 'absent'
          : code === undefined
            ? 'present'
            : `code ${folder.code}`,
        code === undefined ? 'present' : `code ${code}`,
      );
    },
  );

/** «پوشه «…» ثبت نشده باشد» */
export const EnsureFolderIsNotRegistered = (path: string): Interaction =>
  Interaction.where(
    d`#actor ensures folder "${path}" is not registered`,
    async (actor) => {
      await ensuring(
        actor,
        d`whether folder "${path}" exists`,
        folderAt(await readFolders(actor), path) !== undefined,
        false,
      );
    },
  );

/** «پوشه/هیچ پوشه جدیدی/دیگری ثبت نشده باشد» — no folder the tree did not hold before. */
export const EnsureNoNewFolderWasRegistered = (): Interaction =>
  Interaction.where(
    '#actor ensures no new folder was registered',
    async (actor) => {
      const before = new Set(
        theTreeNotedBeforeTheAttempt().folders.map((folder) => folder.id),
      );
      await ensuring(
        actor,
        'the folders registered since the attempt',
        (await readFolders(actor))
          .filter((folder) => !before.has(folder.id))
          .map((folder) => folder.fullName),
        [],
      );
    },
  );

/** «پوشه «A › B» شامل پوشه «X» و محصول «Y» باشد» — both directly in it. */
export const EnsureFolderHoldsFolderAndProduct = (
  path: string,
  folderName: string,
  productName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures folder "${path}" holds folder "${folderName}" and product "${productName}"`,
    async (actor) => {
      const folders = await readFolders(actor);
      const products = await readProducts(actor);
      const parent = folderAt(folders, path);
      await ensuring(
        actor,
        d`what folder "${path}" directly holds`,
        {
          folder: folders.some(
            (folder) =>
              parent !== undefined &&
              folder.parentId === parent.id &&
              folder.name === folderName,
          ),
          product: products.some(
            (product) =>
              parent !== undefined &&
              product.folderId === parent.id &&
              product.name === productName,
          ),
        },
        { folder: true, product: true },
      );
    },
  );

// ---------------------------------------------------------------------------------------------
// What the actor was told — over the API (this feature's «تلاش …»), or in the browser (a refused
// similar product, registring-product's last rule): `common/refusal-door-context.ts`.

/**
 * In the browser: the product form stays open and its alert says so. The Persian wording is the
 * frontend's (`server-errors.ts`: «این نام در همین پوشه …» / «این کد در همین پوشه …»). Only the
 * word that tells the two apart is asserted.
 */
const EnsureTheProductFormSays = (word: string): Task =>
  Task.where(
    d`#actor ensures the product form says the ${word} is taken`,
    WaitUntil(Text.of(ProductsPage.formError()), includes(word)),
  );

/** «پیغام خطای تکراری بودن نام نشان داده شود» — 409 `product-tree-name-taken`. */
export const EnsureToldTheNameIsTaken = (): Task =>
  lastRefusalDoor() === 'browser'
    ? EnsureTheProductFormSays('نام')
    : EnsureProblemDetail(409, 'product-tree-name-taken');

/** «پیغام خطای تکراری بودن کد نشان داده شود» — 409 `product-tree-code-taken`. */
export const EnsureToldTheCodeIsTaken = (): Task =>
  lastRefusalDoor() === 'browser'
    ? EnsureTheProductFormSays('کد')
    : EnsureProblemDetail(409, 'product-tree-code-taken');

/** «به او گفته شود که نام کامل «…» قبلا برای محصول دیگری ثبت شده است» — 409
 * `product-full-name-taken`, naming the full name. */
export const EnsureToldTheFullNameIsTaken = (fullName: string): Task =>
  Task.where(
    d`#actor ensures they were told full name "${fullName}" is taken`,
    EnsureProblemDetail(409, 'product-full-name-taken'),
    Ensure.that(
      LastResponse.body<ProblemDetailBody & { fullName: string }>().fullName,
      equals(fullName),
    ),
  );

/** «پیغام خطای عدم امکان زیرمجموعه برای محصول نشان داده شود» */
export const EnsureToldAProductCannotHaveChildren = (): Task =>
  EnsureProblemDetail(409, 'product-cannot-have-children');

/** «پیغام خطای مجاز نبودن «/» در کد …» — 400 `validation-error` on `code`. */
export const EnsureToldTheCodeMayNotHoldASlash = (): Task =>
  EnsureValidationErrorFor('code');

/** «پیغام خطای خالی بودن نام / کد …» — 400 `validation-error` on that field. */
export const EnsureToldTheFieldIsEmpty = (field: 'name' | 'code'): Task =>
  EnsureValidationErrorFor(field);
