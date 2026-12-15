import {
  AnswersQuestions,
  CollectsArtifacts,
  d,
  Interaction,
  Question,
  UsesAbilities,
} from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import {
  DeleteRequest,
  GetRequest,
  LastResponse,
  PatchRequest,
  PostRequest,
  Send,
} from '@serenity-js/rest';
import { ProductSummary } from './view-product-list';
import {
  codesOf,
  folderIdAlong,
  isTheProductNamed,
  isTwoDigitCode,
  ownNameOf,
  parentPathOf,
  pathOf,
  segmentsOf,
} from './product-path';

/**
 * The product tree's folders as the API keeps them (`docs/superpowers/plans/2026-11-28-product-
 * tree.md`, Contract): `GET product-folders` is the flat list, each folder pointing at its parent
 * (null at the root); `POST product-folders` `{ parentId, name }` answers 201 `{ id }`, and the
 * system gives the folder its code (issue #148).
 *
 * A path is resolved by walking it from the root, name by name, so two folders of one name in
 * different branches («شبکه › UTP › مس», «کواکسیال › مس») are never confused.
 */

export interface ProductFolderSummary {
  id: string;
  parentId: string | null;
  name: string;
  code: string;
  fullName: string;
  fullCode: string;
}

export type Reader = UsesAbilities & AnswersQuestions & CollectsArtifacts;

/** `GET resource` as `actor`, which must answer 200. */
export const read = async <T>(actor: Reader, resource: string): Promise<T> => {
  await Send.a(GetRequest.to(resource)).performAs(actor);
  await Ensure.that(LastResponse.status(), equals(200)).performAs(actor);
  return actor.answer(LastResponse.body<T>());
};

export const readFolders = (actor: Reader): Promise<ProductFolderSummary[]> =>
  read<ProductFolderSummary[]>(actor, 'product-folders');

/**
 * The id of the folder at `path`: `null` for the empty path (the root), `undefined` when some
 * folder along it does not exist.
 */
export const folderIdAt = (
  folders: ProductFolderSummary[],
  path: string,
): string | null | undefined => folderIdAlong(folders, path);

/**
 * The products `nameOrPath` names, as `actor` reads them now (`GET products`, then `GET
 * product-folders`, so the last response is the folders'): by full name, or — a manually named
 * product, issue #141 — by its own name in the path's folder (`product-path.ts#isTheProductNamed`).
 */
export const productsNamed = async (
  actor: UsesAbilities & AnswersQuestions,
  nameOrPath: string,
): Promise<ProductSummary[]> => {
  // A `Question`'s callback is typed without `CollectsArtifacts`, though the one that calls it is
  // always an `Actor`, which has it: `Send` needs it to report the request.
  const reader = actor as Reader;
  const products = await read<ProductSummary[]>(reader, 'products');
  const folders = await readFolders(reader);
  return products.filter((product) =>
    isTheProductNamed(product, nameOrPath, folders),
  );
};

/** The folder at `path` (never the root), or `undefined`. */
export const folderAt = (
  folders: ProductFolderSummary[],
  path: string,
): ProductFolderSummary | undefined => {
  const id = folderIdAt(folders, path);
  return id ? folders.find((folder) => folder.id === id) : undefined;
};

export const theFolderAt = (
  folders: ProductFolderSummary[],
  path: string,
): ProductFolderSummary => {
  const folder = folderAt(folders, path);
  if (!folder) {
    throw new Error(`No folder is registered at "${path}".`);
  }
  return folder;
};

/** The id of the folder at `path` (null for the root), which must exist. */
export const theFolderIdAt = (
  folders: ProductFolderSummary[],
  path: string,
): string | null => {
  const id = folderIdAt(folders, path);
  if (id === undefined) {
    throw new Error(`No folder is registered at "${path}".`);
  }
  return id;
};

/** Every folder below `folderId`, at any depth. */
export const foldersBelow = (
  folders: ProductFolderSummary[],
  folderId: string,
): ProductFolderSummary[] => {
  const children = folders.filter((folder) => folder.parentId === folderId);
  return children.flatMap((child) => [
    child,
    ...foldersBelow(folders, child.id),
  ]);
};

const theIdJustRegistered = async (actor: Reader): Promise<string> => {
  await Ensure.that(LastResponse.status(), equals(201)).performAs(actor);
  return (await actor.answer(LastResponse.body<{ id: string }>())).id;
};

/** `POST product-folders` as `actor`, which must succeed. Answers the folder's id; its code is the
 * smallest one free under the parent. */
const registerFolder = async (
  actor: Reader,
  parentId: string | null,
  name: string,
): Promise<string> => {
  await Send.a(
    PostRequest.to('product-folders').with({ parentId, name }),
  ).performAs(actor);
  return theIdJustRegistered(actor);
};

/** A folder as it stood before the automatic codes, its code stored as written — the test stack's
 * `POST testing/products/legacy-folders`. */
const registerLegacyFolder = async (
  actor: Reader,
  parentId: string | null,
  name: string,
  code: string,
): Promise<string> => {
  await Send.a(
    PostRequest.to('testing/products/legacy-folders').with({
      name,
      code,
      parentId,
    }),
  ).performAs(actor);
  return theIdJustRegistered(actor);
};

/** Makes `code` the code of the folder just registered: changed only if the system gave it another.
 * A sibling already holding `code` is refused (409), and fails the precondition here. */
const giveTheFolderCode = async (
  actor: Reader,
  id: string,
  code: string,
): Promise<void> => {
  const folder = (await readFolders(actor)).find(
    (candidate) => candidate.id === id,
  );
  if (folder === undefined) {
    throw new Error(`The folder just registered (${id}) is not in the tree.`);
  }
  if (folder.code === code) {
    return;
  }
  await Send.a(
    PatchRequest.to(`product-folders/${id}`).with({ name: folder.name, code }),
  ).performAs(actor);
  await Ensure.that(LastResponse.status(), equals(204)).performAs(actor);
};

/**
 * Makes the folder path `segments` true as `actor`, root first: a folder already there is reused
 * (and must carry the code the step states for it, if it states one — anything else is a
 * contradiction the Gherkin does not mean), a missing one is registered and, where a code is stated,
 * given it. A stated code no folder can have today goes through the legacy door. Answers the id of the last folder, `null` for the empty path.
 */
export const ensureFolderPath = async (
  actor: Reader,
  segments: string[],
  codes: Array<string | undefined> = [],
): Promise<string | null> => {
  const folders = await readFolders(actor);
  let parentId: string | null = null;
  for (const [index, name] of segments.entries()) {
    const code = codes[index];
    const existing = folders.find(
      (candidate) =>
        (candidate.parentId ?? null) === parentId && candidate.name === name,
    );
    if (existing) {
      if (code !== undefined && existing.code !== code) {
        throw new Error(
          `Folder "${pathOf(segments.slice(0, index + 1))}" is registered with code ` +
            `"${existing.code}", not "${code}".`,
        );
      }
      parentId = existing.id;
      continue;
    }
    if (code !== undefined && !isTwoDigitCode(code)) {
      parentId = await registerLegacyFolder(actor, parentId, name, code);
      continue;
    }
    parentId = await registerFolder(actor, parentId, name);
    if (code !== undefined) {
      await giveTheFolderCode(actor, parentId, code);
    }
  }
  return parentId;
};

/**
 * «… مسیر پوشه های «A › B» (با کدهای «1 › 2») در سیستم ثبت شده باشد», «… پوشه «A › B» در سیستم
 * ثبت شده باشد» — every folder of the path, unless it is there.
 */
export const RegisterFolderPath = (path: string, codes?: string): Interaction =>
  Interaction.where(
    d`#actor makes sure the folders of "${path}" are registered`,
    async (actor) => {
      await ensureFolderPath(
        actor,
        segmentsOf(path),
        codes === undefined ? [] : codesOf(codes),
      );
    },
  );

/** «… پوشه «X» با کد «C» در پوشه «A › B» ثبت شده باشد» — the parent path, then X with code C. */
export const RegisterFolderIn = (
  parentPath: string,
  name: string,
  code: string,
): Interaction =>
  Interaction.where(
    d`#actor makes sure folder "${name}" with code "${code}" is registered in "${parentPath}"`,
    async (actor) => {
      const parent = segmentsOf(parentPath);
      await ensureFolderPath(
        actor,
        [...parent, name],
        [...parent.map(() => undefined), code],
      );
    },
  );

/** «… پوشه «A › X» با کد «C» در سیستم ثبت شده باشد» — X (the last name) carries code C. */
export const RegisterFolderAt = (path: string, code: string): Interaction =>
  RegisterFolderIn(parentPathOf(path), ownNameOf(path), code);

/** A run of nodes by their codes, «N پوشه با کدهای «01» تا «90»». */
export interface CodeRun {
  count: number;
  from: string;
  to: string;
}

const codesOfTheRun = ({ count, from, to }: CodeRun): string[] => {
  const first = Number(from);
  if (Number(to) - first + 1 !== count) {
    throw new Error(`"${from}" to "${to}" is not ${count} codes.`);
  }
  return Array.from({ length: count }, (_, index) =>
    String(first + index).padStart(2, '0'),
  );
};

/**
 * «… 90 پوشه با کدهای «01» تا «90» و 9 محصول با کدهای «91» تا «99» در پوشه «X» ثبت شده باشند» — the
 * folders, then the products, registered one after the other in an empty folder, so each is given
 * the next code by itself. One login and one read of the tree for all of them: a read or a login per
 * node would not fit the step timeout. That read checks every node got the code the step states.
 */
export const FillTheFolder = (
  path: string,
  folders: CodeRun,
  products?: CodeRun,
): Interaction =>
  Interaction.where(
    d`#actor fills folder "${path}" with folders ${folders.from} to ${folders.to}`,
    async (actor) => {
      const folderCodes = codesOfTheRun(folders);
      const productCodes =
        products === undefined ? [] : codesOfTheRun(products);
      const parentId = await ensureFolderPath(actor, segmentsOf(path));
      for (const code of folderCodes) {
        await registerFolder(actor, parentId, `پوشه تست ${code}`);
      }
      for (const code of productCodes) {
        await Send.a(
          PostRequest.to('products').with({
            name: `محصول تست ${code}`,
            folderId: parentId,
          }),
        ).performAs(actor);
        await Ensure.that(LastResponse.status(), equals(201)).performAs(actor);
      }
      const held = {
        folders: (await readFolders(actor))
          .filter((folder) => folder.parentId === parentId)
          .map(({ code }) => code)
          .sort(),
        products: (await read<ProductSummary[]>(actor, 'products'))
          .filter((product) => product.folderId === parentId)
          .map(({ code }) => code ?? '')
          .sort(),
      };
      await Ensure.that(
        Question.about(d`the codes folder "${path}" holds`, () => held),
        equals({ folders: folderCodes, products: productCodes }),
      ).performAs(actor);
    },
  );

const deleted = async (actor: Reader, resource: string): Promise<void> => {
  await Send.a(DeleteRequest.to(resource)).performAs(actor);
  await Ensure.that(LastResponse.status(), equals(204)).performAs(actor);
};

/** «… پوشه «…» حذف شده باشد» — with every folder below it. */
export const DeleteFolderAt = (path: string): Interaction =>
  Interaction.where(
    d`#actor deletes folder "${path}" (via API)`,
    async (actor) => {
      const folder = theFolderAt(await readFolders(actor), path);
      await deleted(actor, `product-folders/${folder.id}`);
    },
  );

/** The one product directly in the folder at `folderPath` that `isTheOne` picks, deleted. */
const deleteTheProductIn = async (
  actor: Reader,
  folderPath: string,
  isTheOne: (product: ProductSummary) => boolean,
): Promise<void> => {
  const folderId = theFolderIdAt(await readFolders(actor), folderPath);
  const matches = (await read<ProductSummary[]>(actor, 'products')).filter(
    (product) => (product.folderId ?? null) === folderId && isTheOne(product),
  );
  if (matches.length !== 1) {
    throw new Error(
      `Expected one such product in "${folderPath}", found ${matches.length}.`,
    );
  }
  await deleted(actor, `products/${matches[0].id}`);
};

/** «… محصول «A › X» حذف شده باشد» */
export const DeleteProductAt = (path: string): Interaction =>
  Interaction.where(d`#actor deletes product "${path}" (via API)`, (actor) =>
    deleteTheProductIn(
      actor,
      parentPathOf(path),
      ({ name }) => name === ownNameOf(path),
    ),
  );

/** «محصول دارای کد «C» در پوشه «A» حذف شده باشد» */
export const DeleteProductWithCode = (
  folderPath: string,
  code: string,
): Interaction =>
  Interaction.where(
    d`#actor deletes the product with code "${code}" in "${folderPath}" (via API)`,
    (actor) =>
      deleteTheProductIn(actor, folderPath, (product) => product.code === code),
  );
