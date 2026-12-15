/**
 * How the product tree's Gherkin names a folder (product-tree.feature): a path of names joined by
 * «›» (U+203A) with a space either side — «شبکه › UTP › مس», the family's folder first, then one
 * folder per attribute value in the family's tree order; the empty path is the root. A product is
 * named by its **full name** alone, unique in the whole system. A folder's *full name* is its path's
 * names joined by one space, and a *full code* the path's codes joined by «/».
 */

const PATH_SEPARATOR = ' › ';

const SEPARATOR = '›';

/** The names along `path`, root first. The empty path has none. */
export const segmentsOf = (path: string): string[] =>
  path.trim() === '' ? [] : path.split(SEPARATOR).map((name) => name.trim());

export const pathOf = (segments: string[]): string =>
  segments.join(PATH_SEPARATOR);

/** `path` written the way the backend writes a folder's full name: its names joined by a space. */
export const fullNameOf = (path: string): string => segmentsOf(path).join(' ');

/** Exact, but for surrounding whitespace. Never digit-normalised: the backend stores Latin digits
 * (R5), and a check that also accepted Persian ones would let a wrongly stored «۰.۴۲» pass. */
export const sameTreeText = (a: string, b: string): boolean =>
  a.trim() === b.trim();

/** The codes a «… کدهای "02 › 03 › 04"» phrase, or a full code «02/03/04/01», lists. */
export const codesOf = (codes: string): string[] =>
  codes.includes(SEPARATOR)
    ? segmentsOf(codes)
    : codes.split('/').map((code) => code.trim());

/** The items of a Persian list phrase («مس، CCA») — values, attributes or codes. */
export const itemsOf = (list: string): string[] =>
  list
    .split('،')
    .map((item) => item.trim())
    .filter((item) => item !== '');

/** A folder as far as walking a path needs it. */
export interface FolderLink {
  id: string;
  parentId: string | null;
  name: string;
}

/**
 * The id of the folder at `path`, walked name by name from the root: `null` for the empty path
 * (the root), `undefined` when some folder along it does not exist.
 */
export const folderIdAlong = (
  folders: FolderLink[],
  path: string,
): string | null | undefined => {
  let parentId: string | null = null;
  for (const name of segmentsOf(path)) {
    const folder = folders.find(
      (candidate) =>
        (candidate.parentId ?? null) === parentId && candidate.name === name,
    );
    if (!folder) {
      return undefined;
    }
    parentId = folder.id;
  }
  return parentId;
};

/** The path of the folder `folderId` points at — the empty path for the root. */
export const pathOfTheFolder = (
  folders: FolderLink[],
  folderId: string | null,
): string => {
  const segments: string[] = [];
  let id = folderId;
  while (id !== null) {
    const folder = folders.find((candidate) => candidate.id === id);
    if (!folder) {
      throw new Error(`Folder ${id} is not in the product tree.`);
    }
    segments.unshift(folder.name);
    id = folder.parentId ?? null;
  }
  return pathOf(segments);
};

/** Whether `product` is the one `fullName` names. */
export const isTheProductNamed = (
  product: { fullName: string },
  fullName: string,
): boolean => sameTreeText(product.fullName, fullName);
