import { matchesSearch } from '../i18n/search-normalizer';
import { AppProductFolder } from './product-folders-gateway';
import { AppProduct } from './products-gateway';
import { compareTreeNodeCodes } from './tree-node-code';

/** A folder of the product tree, with what sits in it. */
export interface ProductTreeFolder {
  readonly kind: 'folder';
  /** Unique across folders and products — what the tree tracks and expands a node by. */
  readonly key: string;
  readonly name: string;
  readonly code: string;
  readonly folder: AppProductFolder;
  readonly children: ProductTreeNode[];
}

/** A product — always a leaf. `name` is its own name, or its full name when it has none. */
export interface ProductTreeProduct {
  readonly kind: 'product';
  readonly key: string;
  readonly name: string;
  readonly code: string | null;
  readonly product: AppProduct;
}

export type ProductTreeNode = ProductTreeFolder | ProductTreeProduct;

const byCodeThenName = (a: ProductTreeNode, b: ProductTreeNode): number =>
  compareTreeNodeCodes(a.code, b.code) || a.name.localeCompare(b.name, 'fa');

/**
 * The product tree from the two flat lists the API answers: each folder under its parent, each
 * product under its folder. Folders and products of one parent are listed together by code
 * (`compareTreeNodeCodes`), equal codes by name. A product or folder whose parent is not among `folders` shows at the root — never lost.
 */
export function buildProductTree(
  folders: readonly AppProductFolder[],
  products: readonly AppProduct[],
): ProductTreeNode[] {
  const known = new Set(folders.map((folder) => folder.id));
  const placeOf = (parentId: string | null): string | null =>
    parentId !== null && known.has(parentId) ? parentId : null;

  const foldersIn = groupBy(folders, (folder) => placeOf(folder.parentId));
  const productsIn = groupBy(products, (product) => placeOf(product.folderId));

  const childrenOf = (parentId: string | null): ProductTreeNode[] =>
    [
      ...(foldersIn.get(parentId) ?? []).map((folder): ProductTreeFolder => ({
        kind: 'folder',
        key: `folder:${folder.id}`,
        name: folder.name,
        code: folder.code,
        folder,
        children: childrenOf(folder.id),
      })),
      ...(productsIn.get(parentId) ?? []).map((product): ProductTreeProduct => ({
        kind: 'product',
        key: `product:${product.id}`,
        // A path-named product with no closing phrase (issue #141) has no name of its own.
        name: product.name || product.fullName,
        code: product.code,
        product,
      })),
    ].sort(byCodeThenName);

  return childrenOf(null);
}

/**
 * The tree narrowed to the products whose full name or full code contains `term` (folded like every
 * search, `matchesSearch`), each with the folders above it. A folder never matches on its own name
 * or code — it stays only as the way to a matching product. An empty term leaves the tree as it is.
 */
export function filterProductTree(tree: ProductTreeNode[], term: string): ProductTreeNode[] {
  if (term.trim() === '') {
    return tree;
  }
  const matches = (product: AppProduct): boolean =>
    matchesSearch(product.fullName, term) ||
    (product.fullCode !== null && matchesSearch(product.fullCode, term));

  const narrowed = (nodes: ProductTreeNode[]): ProductTreeNode[] =>
    nodes.flatMap((node): ProductTreeNode[] => {
      if (node.kind === 'product') {
        return matches(node.product) ? [node] : [];
      }
      const children = narrowed(node.children);
      return children.length > 0 ? [{ ...node, children }] : [];
    });

  return narrowed(tree);
}

/** Every folder of `tree`, depth first. */
export function productTreeFolders(tree: readonly ProductTreeNode[]): ProductTreeFolder[] {
  return tree.flatMap((node) =>
    node.kind === 'folder' ? [node, ...productTreeFolders(node.children)] : [],
  );
}

/** The folder `id` and the ids of every folder below it. */
export function descendantFolderIds(
  folders: readonly AppProductFolder[],
  id: string,
): ReadonlySet<string> {
  const found = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const folder of folders) {
      if (folder.parentId !== null && found.has(folder.parentId) && !found.has(folder.id)) {
        found.add(folder.id);
        grew = true;
      }
    }
  }
  return found;
}

function groupBy<T>(
  items: readonly T[],
  keyOf: (item: T) => string | null,
): Map<string | null, T[]> {
  const groups = new Map<string | null, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
}
