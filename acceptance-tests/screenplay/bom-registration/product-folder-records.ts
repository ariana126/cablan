import {
  AnswersQuestions,
  CollectsArtifacts,
  UsesAbilities,
} from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import {
  GetRequest,
  LastResponse,
  PatchRequest,
  PostRequest,
  Send,
} from '@serenity-js/rest';
import { ProductSummary } from './view-product-list';
import { folderIdAlong, isTheProductNamed, segmentsOf } from './product-path';

/**
 * The product tree as the API keeps it: `GET product-folders` is the flat list of folders, each
 * pointing at its parent (null at the root), and `GET products` says which folder each product is
 * in. The system makes and removes the folders itself; only a folder's code is anyone's to change
 * (`PATCH product-folders/:id` `{ code }`, the System Admin).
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

export const readProducts = (actor: Reader): Promise<ProductSummary[]> =>
  read<ProductSummary[]>(actor, 'products');

/** The products whose full name is `fullName`, as `actor` reads them now. */
export const productsNamed = async (
  actor: UsesAbilities & AnswersQuestions,
  fullName: string,
): Promise<ProductSummary[]> =>
  // A `Question`'s callback is typed without `CollectsArtifacts`, though the one that calls it is
  // always an `Actor`, which has it: `Send` needs it to report the request.
  (await readProducts(actor as Reader)).filter((product) =>
    isTheProductNamed(product, fullName),
  );

export const theProductNamed = async (
  actor: Reader,
  fullName: string,
): Promise<ProductSummary> => {
  const [product, ...others] = await productsNamed(actor, fullName);
  if (!product || others.length > 0) {
    throw new Error(
      `Expected one product named "${fullName}", found ${product ? others.length + 1 : 0}.`,
    );
  }
  return product;
};

/** The folder at `path` (never the root), or `undefined`. */
export const folderAt = (
  folders: ProductFolderSummary[],
  path: string,
): ProductFolderSummary | undefined => {
  const id = folderIdAlong(folders, path);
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

/** `folderId` and every folder below it, at any depth. */
export const folderIdsUnder = (
  folders: ProductFolderSummary[],
  folderId: string,
): string[] => [
  folderId,
  ...folders
    .filter((folder) => folder.parentId === folderId)
    .flatMap((child) => folderIdsUnder(folders, child.id)),
];

// ---------------------------------------------------------------------------------------------
// Codes stated by a precondition

/** A folder or product, wherever its code is changed. */
export type CodedResource = 'product-folders' | 'products';

/**
 * Makes `code` the code of a folder or product: changed only if the system gave it another. Asked
 * before anything uses a product below it. A sibling already holding `code` is refused (409), and
 * fails the precondition here.
 */
export const giveTheCode = async (
  actor: Reader,
  resource: CodedResource,
  node: { id: string; code: string | null },
  code: string,
): Promise<void> => {
  if (node.code === code) {
    return;
  }
  await Send.a(
    PatchRequest.to(`${resource}/${node.id}`).with({ code }),
  ).performAs(actor);
  await Ensure.that(LastResponse.status(), equals(204)).performAs(actor);
};

/**
 * Makes `codes` (ascending) the codes of `nodes`, siblings the system coded «01», «02», … in an empty
 * folder. Last first: each then moves up to a code no sibling below it can still hold.
 */
export const giveTheCodes = async (
  actor: Reader,
  resource: CodedResource,
  nodes: Array<{ id: string; code: string | null }>,
  codes: string[],
): Promise<void> => {
  const inOrder = [...nodes].sort((a, b) =>
    (a.code ?? '').localeCompare(b.code ?? ''),
  );
  if (inOrder.length !== codes.length) {
    throw new Error(
      `${codes.length} codes were stated for ${inOrder.length} nodes.`,
    );
  }
  for (const at of codes.keys()) {
    const last = codes.length - 1 - at;
    await giveTheCode(actor, resource, inOrder[last], codes[last]);
  }
};

// ---------------------------------------------------------------------------------------------
// The tree from before the classification

/** The folders of `path` as they stood then, each coded «01», through the test stack's own door —
 * nobody can register a folder any more. Answers the last one's id. */
export const registerLegacyFolders = async (
  actor: Reader,
  path: string,
): Promise<string | undefined> => {
  let parentId: string | undefined;
  for (const name of segmentsOf(path)) {
    await Send.a(
      PostRequest.to('testing/products/legacy-folders').with({
        name,
        code: '01',
        ...(parentId === undefined ? {} : { parentId }),
      }),
    ).performAs(actor);
    parentId = await theIdJustRegistered(actor);
  }
  return parentId;
};

/** A product as it stood then: unclassified, its code stored as written, at the root or in a legacy
 * folder, its full name made from its path. Answers its id. */
export const registerLegacyProduct = async (
  actor: Reader,
  product: { name: string; code: string; folderId?: string },
): Promise<string> => {
  await Send.a(
    PostRequest.to('testing/products/legacy-products').with(product),
  ).performAs(actor);
  return theIdJustRegistered(actor);
};

const theIdJustRegistered = async (actor: Reader): Promise<string> => {
  await Ensure.that(LastResponse.status(), equals(201)).performAs(actor);
  return (await actor.answer(LastResponse.body<{ id: string }>())).id;
};
