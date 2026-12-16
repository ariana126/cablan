import { AppProductFolder } from './product-folders-gateway';
import { AppProduct } from './products-gateway';
import { compareTreeNodeCodes } from './tree-node-code';

/** What a path's parts are joined with: values hold a «/» themselves, and «/» joins codes. */
export const PATH_SEPARATOR = ' › ';

/** A folder of the product tree, with the folders in it. Products are listed beside the tree. */
export interface ProductFolderNode {
  readonly folder: AppProductFolder;
  /** The products filed in it or in any folder below it. */
  readonly productCount: number;
  readonly children: ProductFolderNode[];
}

/**
 * The folder tree from the flat list the API answers: each folder under its parent, siblings by code
 * (`compareTreeNodeCodes`), equal codes by name. A folder whose parent is not among `folders` shows
 * at the root — never lost.
 */
export function buildFolderTree(
  folders: readonly AppProductFolder[],
  products: readonly AppProduct[],
): ProductFolderNode[] {
  const known = new Set(folders.map(({ id }) => id));
  const foldersIn = new Map<string | null, AppProductFolder[]>();
  for (const folder of folders) {
    const parentId =
      folder.parentId !== null && known.has(folder.parentId) ? folder.parentId : null;
    foldersIn.set(parentId, [...(foldersIn.get(parentId) ?? []), folder]);
  }
  const filedIn = new Map<string | null, number>();
  for (const { folderId } of products) {
    filedIn.set(folderId, (filedIn.get(folderId) ?? 0) + 1);
  }

  const childrenOf = (parentId: string | null): ProductFolderNode[] =>
    (foldersIn.get(parentId) ?? [])
      .map((folder): ProductFolderNode => {
        const children = childrenOf(folder.id);
        return {
          folder,
          productCount: children.reduce(
            (total, child) => total + child.productCount,
            filedIn.get(folder.id) ?? 0,
          ),
          children,
        };
      })
      .sort(
        (a, b) =>
          compareTreeNodeCodes(a.folder.code, b.folder.code) ||
          a.folder.name.localeCompare(b.folder.name, 'fa'),
      );

  return childrenOf(null);
}

/** The folder with this id and every folder above it, from the root down; empty at the root or when
 * the folder is not among them. */
export function productTreePath(
  folders: readonly AppProductFolder[],
  folderId: string | null,
): AppProductFolder[] {
  const folder = folders.find(({ id }) => id === folderId);
  return folder === undefined ? [] : [...productTreePath(folders, folder.parentId), folder];
}

/** The names of `productTreePath`: «شبکه», «UTP», «مس». */
export function folderNames(
  folders: readonly AppProductFolder[],
  folderId: string | null,
): string[] {
  return productTreePath(folders, folderId).map(({ name }) => name);
}

/** The ids of a folder and of every folder below it. */
export function withDescendants(
  folders: readonly AppProductFolder[],
  folderId: string,
): ReadonlySet<string> {
  const ids = new Set([folderId]);
  let before: number;
  do {
    before = ids.size;
    for (const { id, parentId } of folders) {
      if (parentId !== null && ids.has(parentId)) {
        ids.add(id);
      }
    }
  } while (ids.size > before);
  return ids;
}
