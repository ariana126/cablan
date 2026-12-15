import { d, Interaction, Question, Task } from '@serenity-js/core';
import { readTheManufacturingInstructions } from './manufacturing-instruction-records';
import {
  Ensure,
  endsWith,
  equals,
  includes,
  or,
} from '@serenity-js/assertions';
import { LastResponse, PostRequest, Send } from '@serenity-js/rest';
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

export {
  DeleteFolderAt,
  DeleteProductAt,
  DeleteProductWithCode,
  FillTheFolder,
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

/** The folder the last attempt would put something in (null: the root, undefined: none yet). */
let destinationOfTheAttempt: string | null | undefined;

export const aimTheAttemptAt = (folderId: string | null): void => {
  destinationOfTheAttempt = folderId;
};

/** Run before every scenario: nothing noted outlives it. */
export const forgetTheProductTreeNotes = (): void => {
  destinationOfTheAttempt = undefined;
  nodesFromBeforeTheCoding = undefined;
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
   * there; a fresh composition. The product carries C when a code is stated, and whatever the
   * system gave it otherwise. */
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

  /** «… محصول «A › B › X» با کد کامل «02/03/01» …» — each folder of the path with its code, the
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

/** «برای آن محصول هیچ روش تولیدی ثبت نشده باشد» — checked, not arranged. */
export const EnsureProductHasNoMiInTheTree = (): Interaction =>
  Interaction.where('#actor ensures that product has no MI', async (actor) => {
    const product = theLastRegisteredProduct();
    const mis = await readTheManufacturingInstructions(actor);
    await Ensure.that(
      mis.filter((mi) => mi.productId === product.id).length,
      equals(0),
    ).performAs(actor);
  });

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

/** «محصول «A › X» با کد «C» (همچنان) در سیستم ثبت شده باشد», «کد کامل محصول «A › X» همچنان با کد «C»
 * تمام شود» — the product is at that path, its own code is C and its full code ends with it. */
export const EnsureProductIsRegisteredWithCode = (
  path: string,
  code: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures product "${path}" is registered with code "${code}"`,
    async (actor) => {
      const product = await theProductAt(actor, path);
      await ensuring(
        actor,
        d`the code of product "${path}", and the last of its full code`,
        { code: product.code, last: codesOf(product.fullCode ?? '').pop() },
        { code, last: code },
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

/** «محصول «X» ثبت نشده باشد» — no product named X the tree did not hold before. X may be written as
 * a path («شبکه › UTP»); its last name is the product's. */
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
          .filter((product) => product.name === ownNameOf(name))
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
// Automatic coding set up over a tree from before it (issue #148)

/** «وقتی کدگذاری خودکار راه اندازی می شود» — the launch migration's own SQL, run again by the test
 * stack over the nodes the legacy doors stored. */
export const SetUpTheAutomaticCoding = (): Task =>
  Task.where(
    '#actor sets the automatic tree codes up',
    Send.a(PostRequest.to('testing/products/tree-code-backfill')),
    Ensure.that(LastResponse.status(), equals(204)),
  );

interface NodePaths {
  folders: string[];
  products: string[];
}

/** «آن ها» — the nodes the last «کدهای … هر کدام یکی از …» was about. */
let nodesFromBeforeTheCoding: NodePaths | undefined;

const theCodesOf = async (
  actor: Reader,
  nodes: NodePaths,
): Promise<string[]> => {
  const folders = await readFolders(actor);
  const products = await readProducts(actor);
  return [
    ...nodes.folders.map((path) => folderAt(folders, path)),
    ...nodes.products.map((path) => productAt(products, folders, path)),
  ].map((node, index) => {
    if (!node) {
      throw new Error(
        `"${[...nodes.folders, ...nodes.products][index]}" is not in the tree.`,
      );
    }
    return node.code ?? 'none';
  });
};

/** «کدهای پوشه «…» و محصولات «…» و «…» هر کدام یکی از «tmp-1»، «tmp-2» و «tmp-3» باشد» */
export const EnsureEachCodeIsOneOf = (
  nodes: NodePaths,
  codes: string[],
): Interaction =>
  Interaction.where(
    d`#actor ensures the code of each of ${nodes} is one of ${codes}`,
    async (actor) => {
      nodesFromBeforeTheCoding = nodes;
      await ensuring(
        actor,
        d`the codes of ${nodes} that are none of ${codes}`,
        (await theCodesOf(actor, nodes)).filter(
          (code) => !codes.includes(code),
        ),
        [],
      );
    },
  );

/** «هیچ دو تایی از آن ها کد یکسان نداشته باشند» */
export const EnsureNoTwoOfThemShareACode = (): Interaction =>
  Interaction.where(
    '#actor ensures no two of those nodes share a code',
    async (actor) => {
      if (!nodesFromBeforeTheCoding) {
        throw new Error('No step named the nodes «آن ها» is about.');
      }
      const codes = await theCodesOf(actor, nodesFromBeforeTheCoding);
      await ensuring(
        actor,
        'the codes held more than once',
        codes.filter((code, index) => codes.indexOf(code) !== index),
        [],
      );
    },
  );

// ---------------------------------------------------------------------------------------------
// What the actor was told — over the API (this feature's «تلاش …»), or in the browser (a refused
// similar product, registring-product's last rule): `common/refusal-door-context.ts`.

/**
 * The answer an attempt got, judged by its own step: refused, with one of `statuses`. What the
 * message says is the following «پیغام خطای …» / «به او گفته شود …»'s; some attempts have none, and
 * their other facts would hold after any failed request.
 */
export const EnsureTheAttemptWasRefusedWith = (statuses: number[]): Task =>
  Task.where(
    d`#actor ensures the attempt was refused with one of ${statuses}`,
    Ensure.that(
      LastResponse.status(),
      or(...statuses.map((status) => equals(status))),
    ),
  );

/**
 * In the browser: the product form stays open and its alert says so. The Persian wording is the
 * frontend's (`server-errors.ts`: «این نام در همین پوشه …»). Only «نام» is asserted.
 */
const EnsureTheProductFormSaysTheNameIsTaken = (): Task =>
  Task.where(
    '#actor ensures the product form says the name is taken',
    WaitUntil(Text.of(ProductsPage.formError()), includes('نام')),
  );

/** «پیغام خطای تکراری بودن نام نشان داده شود» — 409 `product-tree-name-taken`. */
export const EnsureToldTheNameIsTaken = (): Task =>
  lastRefusalDoor() === 'browser'
    ? EnsureTheProductFormSaysTheNameIsTaken()
    : EnsureProblemDetail(409, 'product-tree-name-taken');

/** «پیغام خطای تکراری بودن کد نشان داده شود» — 409 `product-tree-code-taken`. Only a code change
 * can be refused for it, and every attempt at one goes over the API. */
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

/** «پیغام خطای نامعتبر بودن کد …» — 400 `validation-error` on `code`. */
export const EnsureToldTheCodeIsInvalid = (): Task =>
  EnsureValidationErrorFor('code');

/** «پیغام خطای خالی بودن نام …» — 400 `validation-error` on `name`. */
export const EnsureToldTheNameIsEmpty = (): Task =>
  EnsureValidationErrorFor('name');
