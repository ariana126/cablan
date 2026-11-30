import {
  AnswersQuestions,
  CollectsArtifacts,
  d,
  Interaction,
  UsesAbilities,
} from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { GetRequest, LastResponse, PostRequest, Send } from '@serenity-js/rest';
import { freshFolderCode } from './product-details';
import { ProductSummary } from './view-product-list';
import {
  codesOf,
  folderIdAlong,
  isTheProductNamed,
  ownNameOf,
  parentPathOf,
  pathOf,
  segmentsOf,
} from './product-path';

/**
 * The product tree's folders as the API keeps them (`docs/superpowers/plans/2026-11-28-product-
 * tree.md`, Contract): `GET product-folders` is the flat list, each folder pointing at its parent
 * (null at the root); `POST product-folders` `{ parentId, name, code }` answers 201 `{ id }`.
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

/**
 * Makes the folder path `segments` true as `actor`, root first: a folder already there is reused
 * (and must carry the code the step states for it, if it states one — anything else is a
 * contradiction the Gherkin does not mean), a missing one is registered with its stated code or
 * `freshFolderCode()`. Answers the id of the last folder, `null` for the empty path.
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
    await Send.a(
      PostRequest.to('product-folders').with({
        parentId,
        name,
        code: code ?? freshFolderCode(),
      }),
    ).performAs(actor);
    await Ensure.that(LastResponse.status(), equals(201)).performAs(actor);
    parentId = (await actor.answer(LastResponse.body<{ id: string }>())).id;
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
