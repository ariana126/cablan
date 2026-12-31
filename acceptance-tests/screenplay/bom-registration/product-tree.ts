import { d, Interaction, Question, Task } from '@serenity-js/core';
import {
  and,
  contain,
  Ensure,
  equals,
  includes,
  or,
} from '@serenity-js/assertions';
import {
  DeleteRequest,
  LastResponse,
  PostRequest,
  Send,
} from '@serenity-js/rest';
import { Text } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { lastRefusalDoor } from '../common/refusal-door-context';
import { OpenDialog } from '../ui/dialog-alert';
import {
  EnsureProblemDetail,
  EnsureValidationErrorFor,
  ProblemDetailBody,
} from '../common/problem-detail';
import { readTheManufacturingInstructions } from './manufacturing-instruction-records';
import {
  freshProductDetails,
  NewProductDetails,
  rememberRegisteredProduct,
  theLastRegisteredProduct,
} from './product-details';
import {
  codesOf,
  fullNameOf,
  isTheProductNamed,
  pathOfTheFolder,
  segmentsOf,
} from './product-path';
import {
  folderAt,
  giveTheCode,
  giveTheCodes,
  ProductFolderSummary,
  readFolders,
  Reader,
  readProducts,
  registerLegacyFolders,
  registerLegacyProduct,
  theFolderAt,
  theProductNamed,
} from './product-folder-records';
import {
  allowAlso,
  Classification,
  fillIn,
  ProductAttributeSummary,
  ProductFamilySummary,
  readAttributes,
  readFamilies,
  registerProductRequest,
  theFamilyNamed,
  valuesAlong,
} from './product-classification-records';
import { RegisterProductUnlessRegistered } from './register-product';
import { ProductSummary } from './view-product-list';

/**
 * product-tree.feature over the API: products and codes as preconditions, the tree and the
 * classification noted before an action, and every fact the feature states about the tree. Every
 * task here is meant to be performed by یاشار (`common/observer.ts#performAsTheSystemAdmin`) or, for
 * facts, by an observer other than the actor (`#performAsAnObserverOtherThanTheActor`) — never by
 * the actor under test, whose last response a following «پیغام خطای …» still judges.
 */

// ---------------------------------------------------------------------------------------------
// What the scenario noted

export interface TheTree {
  folders: ProductFolderSummary[];
  products: ProductSummary[];
  families: ProductFamilySummary[];
  attributes: ProductAttributeSummary[];
}

export const readTheTree = async (actor: Reader): Promise<TheTree> => ({
  folders: await readFolders(actor),
  products: await readProducts(actor),
  families: await readFamilies(actor),
  attributes: await readAttributes(actor),
});

let notedTree: TheTree | undefined;
/** «آن محصول» — the product the last fact found, or the last action was about. */
let productOfTheScenario: string | undefined;

/** The folder the last attempt would put something in (null: the root, undefined: none yet). */
let destinationOfTheAttempt: string | null | undefined;

export const aimTheAttemptAt = (folderId: string | null): void => {
  destinationOfTheAttempt = folderId;
};

/** Run before every scenario: nothing noted outlives it. */
export const forgetTheProductTreeNotes = (): void => {
  destinationOfTheAttempt = undefined;
  notedTree = undefined;
  productOfTheScenario = undefined;
};

/** Folders, products, families and attributes as they stood before the action being judged. */
export const theNotedTree = (): TheTree => {
  if (!notedTree) {
    throw new Error(
      'The product tree was not noted before the action this step judges — expected the ' +
        "action's step to note it first.",
    );
  }
  return notedTree;
};

/** Everything as it stands — what «… ثبت نشده باشد» and «… تغییر نکرده باشد» compare with. */
export const NoteTheProductTree = (): Interaction =>
  Interaction.where('#actor notes the product tree', async (actor) => {
    notedTree = await readTheTree(actor);
  });

/** The product named `fullName` when the tree was noted. */
export const theNotedProduct = (fullName: string): ProductSummary => {
  const product = theNotedTree().products.find((candidate) =>
    isTheProductNamed(candidate, fullName),
  );
  if (!product) {
    throw new Error(`No product named "${fullName}" was noted.`);
  }
  return product;
};

/** The noted product `fullName` is «آن محصول» from here on, whatever it is named next. */
export const speakOfTheNotedProduct = (fullName: string): void => {
  productOfTheScenario = theNotedProduct(fullName).id;
};

// ---------------------------------------------------------------------------------------------
// Preconditions

/** «محصول «X» (یا محصولی با نام دستی «X») در پوشه «A › B» ثبت شده باشد» — in the family and with the
 * values that folder is made of. */
export const PlaceProductInTheTree = (
  details: Pick<NewProductDetails, 'name' | 'folder' | 'naming'>,
): Task =>
  RegisterProductUnlessRegistered(
    freshProductDetails({ ...details, components: [] }),
  );

/** «محصول «X» با کد «TMP-1» در ریشه درخت باشد» — only a product from before the classification is
 * at the root. */
export const PlaceProductAtTheRoot = (name: string, code = 'TMP-1'): Task =>
  RegisterProductUnlessRegistered(
    freshProductDetails({ name, components: [], legacyCode: code }),
  );

/** «پوشه «A › B» با کد «C» در سیستم ثبت شده باشد», as a precondition: the folder is there already,
 * made by a product below it; its code is changed only if the system gave it another. */
export const GiveTheFolderItsCode = (path: string, code: string): Interaction =>
  Interaction.where(
    d`#actor makes sure folder "${path}" has code "${code}"`,
    async (actor) =>
      giveTheCode(
        actor,
        'product-folders',
        theFolderAt(await readFolders(actor), path),
        code,
      ),
  );

/** «پوشه های مسیر «A › B» کدهای «02 › 03» را داشته باشند» — each folder along the path its own. */
export const GiveTheFoldersOfThePathTheirCodes = (
  path: string,
  codes: string,
): Task => {
  const segments = segmentsOf(path);
  const codeOfEach = codesOf(codes);
  if (segments.length !== codeOfEach.length) {
    throw new Error(
      `"${path}" has ${segments.length} folders but "${codes}" has ${codeOfEach.length} codes.`,
    );
  }
  return Task.where(
    d`#actor makes sure the folders of "${path}" have codes "${codes}"`,
    ...segments.map((_name, at) =>
      GiveTheFolderItsCode(
        segments.slice(0, at + 1).join(' › '),
        codeOfEach[at],
      ),
    ),
  );
};

/** One product of a fixture that needs up to 99: the family is worked out once, not per product, so
 * the step stays well inside its timeout. In turn, never in parallel — the system gives codes in
 * the order products arrive. */
const registerInTheFamily = async (
  actor: Reader,
  classification: Classification,
  name: string,
): Promise<void> => {
  await Send.a(registerProductRequest(classification, name)).performAs(actor);
  await Ensure.that(LastResponse.status(), equals(201)).performAs(actor);
};

/**
 * «پوشه هایی با کدهای «01، 03» در پوشه «شبکه» ثبت شده باشند» — one folder per code directly below
 * the family's, each made the only way a folder is: by a product with a value of its own for the
 * family's first attribute. The values are the fixture's, named so that none is one a step uses.
 */
export const FillTheFamilyFolderWithFolders = (
  familyName: string,
  codes: string[],
): Interaction =>
  Interaction.where(
    d`#actor fills folder "${familyName}" with ${codes.length} folders`,
    async (actor) => {
      const values = codes.map((code) => `مقدار تست ${code}`);
      const family = await allowAlso(
        actor,
        await theFamilyNamed(actor, familyName),
        0,
        [],
        values,
      );
      for (const value of values) {
        await registerInTheFamily(
          actor,
          {
            family,
            values: await fillIn(actor, family, {
              [family.attributes[0].name]: value,
            }),
            naming: 'automatic',
          },
          '',
        );
      }
      const folders = await readFolders(actor);
      const parent = theFolderAt(folders, familyName);
      await giveTheCodes(
        actor,
        'product-folders',
        folders.filter(({ parentId }) => parentId === parent.id),
        codes,
      );
    },
  );

/** «محصولاتی با کدهای «01، 03» در پوشه «A › B» ثبت شده باشند» — manually named, since a folder at
 * the end of a path holds one automatically named product at most. */
export const FillTheFolderWithProducts = (
  path: string,
  codes: string[],
): Interaction =>
  Interaction.where(
    d`#actor fills folder "${path}" with ${codes.length} products`,
    async (actor) => {
      const family = await theFamilyNamed(actor, segmentsOf(path)[0]);
      const values = await fillIn(actor, family, valuesAlong(family, path));
      for (const code of codes) {
        await registerInTheFamily(
          actor,
          { family, values, naming: 'manual' },
          `محصول تست ${code}`,
        );
      }
      const folder = theFolderAt(await readFolders(actor), path);
      await giveTheCodes(
        actor,
        'products',
        (await readProducts(actor)).filter(
          ({ folderId }) => folderId === folder.id,
        ),
        codes,
      );
    },
  );

const deleteTheProduct = async (
  actor: Reader,
  { id }: ProductSummary,
): Promise<void> => {
  await Send.a(DeleteRequest.to(`products/${id}`)).performAs(actor);
  await Ensure.that(LastResponse.status(), equals(204)).performAs(actor);
};

/** «محصول «…» حذف شده باشد» */
export const DeleteProductNamed = (fullName: string): Interaction =>
  Interaction.where(
    d`#actor deletes product "${fullName}" (via API)`,
    async (actor) =>
      deleteTheProduct(actor, await theProductNamed(actor, fullName)),
  );

/** «محصول دارای کد «95» در پوشه «…» حذف شده باشد» */
export const DeleteProductWithCode = (
  path: string,
  code: string,
): Interaction =>
  Interaction.where(
    d`#actor deletes the product with code "${code}" in "${path}" (via API)`,
    async (actor) => {
      const folder = theFolderAt(await readFolders(actor), path);
      const product = (await readProducts(actor)).find(
        (candidate) =>
          candidate.folderId === folder.id && candidate.code === code,
      );
      if (!product) {
        throw new Error(`No product with code "${code}" is in "${path}".`);
      }
      await deleteTheProduct(actor, product);
    },
  );

/** «پیش از طبقه بندی بر اساس ویژگی ها، محصول «X» در پوشه «A › B» ثبت شده باشد» — through the test
 * stack's legacy doors; from here on it is named by the full name its path gave it then. */
export const RegisterProductFromBeforeTheClassification = (
  name: string,
  path: string,
): Interaction =>
  Interaction.where(
    d`#actor registers product "${name}" in "${path}" as it stood before the classification`,
    async (actor) => {
      const folderId = await registerLegacyFolders(actor, path);
      const id = await registerLegacyProduct(actor, {
        name,
        code: '01',
        folderId,
      });
      rememberRegisteredProduct({ id, name: `${fullNameOf(path)} ${name}` });
    },
  );

/** «وقتی طبقه بندی بر اساس ویژگی ها راه اندازی می شود» — the launch migration's own SQL, run again by
 * the test stack over what the legacy doors stored. */
export const LaunchTheClassification = (): Task =>
  Task.where(
    '#actor launches the product classification',
    Send.a(PostRequest.to('testing/products/classification-carry-over')),
    Ensure.that(LastResponse.status(), equals(204)),
  );

/** «هیچ روش تولیدی ثبت نشده باشد» for «آن محصول» / «این محصولات» — checked, not arranged: no step
 * before it registers one. */
export const EnsureNoProductHasAnMi = (): Interaction =>
  Interaction.where('#actor ensures no product has an MI', async (actor) =>
    ensuring(
      actor,
      'the MIs registered',
      (await readTheManufacturingInstructions(actor)).map(
        ({ miCode }) => miCode,
      ),
      [],
    ),
  );

/** The full name of the product the last precondition registered — «آن محصول» in another one. */
export const theNameOfThatProduct = (): string =>
  theLastRegisteredProduct().name;

// ---------------------------------------------------------------------------------------------
// Facts about products

export const ensuring = async <T>(
  actor: Reader,
  description: string,
  actual: T,
  expected: T,
): Promise<void> =>
  Ensure.that(
    Question.about(description, () => actual),
    equals(expected),
  ).performAs(actor);

/** «نام کامل محصول (همچنان) «…» باشد» — exactly one product has that full name; it is «آن» from here
 * on. */
export const EnsureThereIsAProductWithFullName = (
  fullName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures a product's full name is "${fullName}"`,
    async (actor) => {
      const matches = (await readProducts(actor)).filter((product) =>
        isTheProductNamed(product, fullName),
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

/** What a step says of one product. */
export interface ExpectedOfAProduct {
  fullName?: string;
  /** Its folder's path, family first. */
  path?: string;
  attribute?: { name: string; value: string };
}

const ensureTheProductIs = async (
  actor: Reader,
  product: ProductSummary,
  expected: ExpectedOfAProduct,
): Promise<void> => {
  const actual: ExpectedOfAProduct = {};
  if (expected.fullName !== undefined) {
    actual.fullName = product.fullName;
  }
  if (expected.path !== undefined) {
    actual.path = pathOfTheFolder(await readFolders(actor), product.folderId);
  }
  if (expected.attribute !== undefined) {
    const { name } = expected.attribute;
    actual.attribute = {
      name,
      value:
        product.attributes.find(({ attributeName }) => attributeName === name)
          ?.valueName ?? 'none',
    };
  }
  await ensuring(
    actor,
    d`what product "${product.fullName}" is`,
    actual,
    expected,
  );
};

/** «آن محصول» / «محصول …» with no name, after a fact or an action that named it. */
export const EnsureTheProductOfTheScenarioIs = (
  expected: ExpectedOfAProduct,
): Interaction =>
  Interaction.where(
    d`#actor ensures that product is ${expected}`,
    async (actor) =>
      ensureTheProductIs(actor, await theProductOfTheScenario(actor), expected),
  );

/** «محصول «X» در پوشه «A › B» ثبت شده باشد», «مسیر محصول «X» «A › B» باشد» — it is «آن» from here
 * on. */
export const EnsureProductIsInFolder = (
  fullName: string,
  path: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures product "${fullName}" is in folder "${path}"`,
    async (actor) => {
      const product = await theProductNamed(actor, fullName);
      productOfTheScenario = product.id;
      await ensureTheProductIs(actor, product, { path });
    },
  );

/** «کد کامل محصول «X» (همچنان) «…» باشد» */
export const EnsureProductFullCodeIs = (
  fullName: string,
  fullCode: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures the full code of product "${fullName}" is "${fullCode}"`,
    async (actor) =>
      ensuring(
        actor,
        d`the full code of "${fullName}"`,
        (await theProductNamed(actor, fullName)).fullCode,
        fullCode,
      ),
  );

/** «محصول «X» با کد «C» (همچنان) در سیستم ثبت شده باشد» — its own code is C and its full code ends
 * with it. */
export const EnsureProductIsRegisteredWithCode = (
  fullName: string,
  code: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures product "${fullName}" is registered with code "${code}"`,
    async (actor) => {
      const product = await theProductNamed(actor, fullName);
      await ensuring(
        actor,
        d`the code of product "${fullName}", and the last of its full code`,
        { code: product.code, last: codesOf(product.fullCode ?? '').pop() },
        { code, last: code },
      );
    },
  );

/** «محصول «X» با کدی که با «TMP-» شروع می شود در ریشه درخت باشد» */
export const EnsureProductIsAtTheRootWithCodeLike = (
  fullName: string,
  prefix: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures product "${fullName}" is at the root with a "${prefix}" code`,
    async (actor) => {
      const { folderId, code, fullCode } = await theProductNamed(
        actor,
        fullName,
      );
      await ensuring(
        actor,
        d`where product "${fullName}" is, and whether "${code}" is such a code and all of its full code`,
        {
          folderId,
          suchACode: new RegExp(`^${prefix}[0-9]+$`).test(code ?? ''),
          fullCode,
        },
        { folderId: null, suchACode: true, fullCode: code },
      );
    },
  );

/** «محصولی با کد «TMP-254» در ریشه درخت نباشد» */
export const EnsureNoProductIsAtTheRootWithCode = (code: string): Interaction =>
  Interaction.where(
    d`#actor ensures no product with code "${code}" is at the root`,
    async (actor) =>
      ensuring(
        actor,
        d`the products at the root with code "${code}"`,
        (await readProducts(actor))
          .filter(
            (product) => product.folderId === null && product.code === code,
          )
          .map(({ fullName }) => fullName),
        [],
      ),
  );

/** «محصول «…» تغییر نکرده باشد» — under its id, exactly as noted before the action. */
export const EnsureTreeProductIsUnchangedSinceNoted = (
  fullName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures product "${fullName}" is unchanged`,
    async (actor) => {
      const noted = theNotedProduct(fullName);
      await ensuring<ProductSummary | undefined>(
        actor,
        d`product "${fullName}" (${noted.id})`,
        (await readProducts(actor)).find(({ id }) => id === noted.id),
        noted,
      );
    },
  );

/** «نام کامل محصول («X») تغییر نکرده باشد» — without a name, «آن محصول»'s. */
export const EnsureTheFullNameIsUnchanged = (fullName?: string): Interaction =>
  Interaction.where(
    '#actor ensures the full name of the product is unchanged',
    async (actor) => {
      const id =
        fullName === undefined
          ? (await theProductOfTheScenario(actor)).id
          : theNotedProduct(fullName).id;
      const named = (products: ProductSummary[]) =>
        products.find((product) => product.id === id)?.fullName ?? 'gone';
      await ensuring(
        actor,
        'the full name of the product',
        named(await readProducts(actor)),
        named(theNotedTree().products),
      );
    },
  );

const pathsOf = ({
  products,
  folders,
}: Pick<TheTree, 'products' | 'folders'>): Record<string, string> =>
  Object.fromEntries(
    products
      .map(
        ({ id, folderId }) => [id, pathOfTheFolder(folders, folderId)] as const,
      )
      .sort(([a], [b]) => a.localeCompare(b)),
  );

/** «مسیر هیچ یک از دو محصول تغییر نکرده باشد» — nor any other's. */
export const EnsureNoPathChanged = (): Interaction =>
  Interaction.where(
    '#actor ensures the path of every product is unchanged',
    async (actor) =>
      ensuring(
        actor,
        'the path of every product, by id',
        pathsOf(await readTheTree(actor)),
        pathsOf(theNotedTree()),
      ),
  );

/** «جنس هادی آن محصول همچنان «مس» و مسیر آن تغییر نکرده باشد» */
export const EnsureTheProductOfTheScenarioKeepsItsPathAnd = (
  attribute: string,
  value: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures that product still has "${attribute}" "${value}" and its path`,
    async (actor) => {
      const product = await theProductOfTheScenario(actor);
      await ensureTheProductIs(actor, product, {
        attribute: { name: attribute, value },
        path: pathsOf(theNotedTree())[product.id],
      });
    },
  );

/** «هیچ محصول جدیدی ثبت نشده باشد» — no product the tree did not hold before. */
export const EnsureNoNewProductWasRegistered = (): Interaction =>
  Interaction.where(
    '#actor ensures no new product was registered',
    async (actor) => {
      const before = new Set(theNotedTree().products.map(({ id }) => id));
      await ensuring(
        actor,
        'the products registered since the attempt',
        (await readProducts(actor))
          .filter(({ id }) => !before.has(id))
          .map(({ fullName }) => fullName),
        [],
      );
    },
  );

// ---------------------------------------------------------------------------------------------
// Facts about folders

/** «پوشه «A › B» (با کد «C») (همچنان) در سیستم ثبت شده باشد» */
export const EnsureFolderIsRegistered = (
  path: string,
  code: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures folder "${path}" is registered with code "${code}"`,
    async (actor) =>
      ensuring(
        actor,
        d`the code of folder "${path}"`,
        folderAt(await readFolders(actor), path)?.code ?? 'no such folder',
        code,
      ),
  );

/** «پوشه «…» دیگر در درخت نباشد» */
export const EnsureFolderIsNotRegistered = (path: string): Interaction =>
  Interaction.where(
    d`#actor ensures folder "${path}" is not in the tree`,
    async (actor) =>
      ensuring(
        actor,
        d`whether folder "${path}" exists`,
        folderAt(await readFolders(actor), path) !== undefined,
        false,
      ),
  );

/** «پوشه «…» فقط یک بار در درخت وجود داشته باشد» — and no folder of its path twice either, which
 * would hide a second one. */
export const EnsureFolderExistsOnce = (path: string): Interaction =>
  Interaction.where(
    d`#actor ensures folder "${path}" is in the tree once`,
    async (actor) => {
      const folders = await readFolders(actor);
      const paths = folders.map(({ id }) => pathOfTheFolder(folders, id));
      const segments = segmentsOf(path);
      await ensuring(
        actor,
        d`how many folders are at each step of "${path}"`,
        segments.map((_name, at) => {
          const step = segments.slice(0, at + 1).join(' › ');
          return paths.filter((candidate) => candidate === step).length;
        }),
        segments.map(() => 1),
      );
    },
  );

/** «شامل پوشه های «X» و «Y» باشد» — directly in the folder at `path`. */
export const EnsureFolderHoldsFolders = (
  path: string,
  names: string[],
): Interaction =>
  Interaction.where(
    d`#actor ensures folder "${path}" holds folders ${names}`,
    async (actor) => {
      const folders = await readFolders(actor);
      const parent = theFolderAt(folders, path);
      const held = folders
        .filter(({ parentId }) => parentId === parent.id)
        .map(({ name }) => name);
      for (const name of names) {
        await Ensure.that(
          Question.about(d`the folders in "${path}"`, () => held),
          contain(name),
        ).performAs(actor);
      }
    },
  );

/** «درخت محصولات تغییر نکرده باشد» — every folder and product as noted. */
export const EnsureTheTreeIsUnchanged = (): Interaction =>
  Interaction.where(
    '#actor ensures the product tree is unchanged',
    async (actor) => {
      const { folders, products } = await readTheTree(actor);
      const noted = theNotedTree();
      await ensuring(
        actor,
        'every folder and product, by id',
        { folders: byId(folders), products: byId(products) },
        { folders: byId(noted.folders), products: byId(noted.products) },
      );
    },
  );

/** `records` in an order of their own, so two reads compare whatever order each came in. */
export const byId = <T extends { id: string }>(records: T[]): T[] =>
  [...records].sort((a, b) => a.id.localeCompare(b.id));

// ---------------------------------------------------------------------------------------------
// What the actor was told — every attempt of these features goes over the API, but for
// registring-temporary-product.feature's taken name

/**
 * The answer an attempt got, judged by its own step: refused, with one of `statuses`. What the
 * message says is the following «پیغام خطای …» / «به او گفته شود …»'s; some attempts have none, and
 * their other facts would hold after any failed request.
 */
export const EnsureTheAttemptWasRefusedWith = (statuses: number[]): Task =>
  Task.where(
    d`#actor ensures the attempt was answered with one of ${statuses}`,
    Ensure.that(
      LastResponse.status(),
      or(...statuses.map((status) => equals(status))),
    ),
  );

/** «پیغام خطای تکراری بودن کد نشان داده شود» — 409 `product-tree-code-taken`. */
export const EnsureToldTheCodeIsTaken = (): Task =>
  EnsureProblemDetail(409, 'product-tree-code-taken');

/** «پیغام خطای تکمیل ظرفیت پوشه نشان داده شود» — 409 `product-tree-parent-full`, naming the folder
 * the attempt aimed at. */
export const EnsureToldTheFolderIsFull = (): Task => {
  if (destinationOfTheAttempt === undefined) {
    throw new Error('No attempt of this scenario aimed at a folder.');
  }
  return Task.where(
    '#actor ensures they were told the folder is full',
    EnsureProblemDetail(409, 'product-tree-parent-full'),
    Ensure.that(
      Question.about('the folder the refusal names', async (actor) => {
        const { folderId } = await actor.answer(
          LastResponse.body<ProblemDetailBody & { folderId: string | null }>(),
        );
        return { folderId };
      }),
      equals({ folderId: destinationOfTheAttempt }),
    ),
  );
};

/** «به او گفته شود که نام کامل «…» قبلا برای محصول دیگری ثبت شده است» — read where the attempt was
 * made (`common/refusal-door-context.ts`): off the still-open product form, or from the API's 409
 * `product-full-name-taken`. Both name the full name. */
export const EnsureToldTheFullNameIsTaken = (fullName: string): Task =>
  lastRefusalDoor() === 'browser'
    ? EnsureTheFormSaysTheFullNameIsTaken(fullName)
    : EnsureTheResponseSaysTheFullNameIsTaken(fullName);

/** Also what a browser attempt's own step judges its answer by. */
export const EnsureTheFormSaysTheFullNameIsTaken = (fullName: string): Task =>
  Task.where(
    d`#actor ensures the product form says full name "${fullName}" is taken`,
    WaitUntil(
      Text.of(OpenDialog.alert()),
      and(includes(`«${fullName}»`), includes('برای محصول دیگری ثبت شده است')),
    ),
  );

const EnsureTheResponseSaysTheFullNameIsTaken = (fullName: string): Task =>
  Task.where(
    d`#actor ensures they were told full name "${fullName}" is taken`,
    EnsureProblemDetail(409, 'product-full-name-taken'),
    Ensure.that(
      LastResponse.body<ProblemDetailBody & { fullName: string }>().fullName,
      equals(fullName),
    ),
  );

/** «پیغام خطای نامعتبر بودن کد …» — 400 `validation-error` on `code`. */
export const EnsureToldTheCodeIsInvalid = (): Task =>
  EnsureValidationErrorFor('code');

/** «پیغام خطای خالی بودن نام …» — 400 `validation-error` on `name`. */
export const EnsureToldTheNameIsEmpty = (): Task =>
  EnsureValidationErrorFor('name');
