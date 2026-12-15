/**
 * How the product tree's Gherkin names a place (product-tree.feature): a path of names joined by
 * «›» (U+203A) with a space either side — «شبکه › UTP › مس». A product is named by its full path, a
 * folder by its own; the empty path is the root. A product's *full name* is its path's names joined
 * by one space and its *full code* its path's codes joined by «/» (the design's R3).
 *
 * A name with no «›» is a path of one segment — a product or folder at the root — so every older
 * scenario's product name («کابل NYY») reads here unchanged: at the root, the own name, the path and
 * the full name are one and the same.
 */

export const PATH_SEPARATOR = ' › ';

const SEPARATOR = '›';

/** The names along `path`, root first. The empty path has none. */
export const segmentsOf = (path: string): string[] =>
  path.trim() === '' ? [] : path.split(SEPARATOR).map((name) => name.trim());

export const pathOf = (segments: string[]): string =>
  segments.join(PATH_SEPARATOR);

/** The last name of `path` — what the node itself is called. */
export const ownNameOf = (path: string): string => {
  const segments = segmentsOf(path);
  return segments[segments.length - 1] ?? '';
};

/** The path of the folder `path` sits in — the empty path for a node at the root. */
export const parentPathOf = (path: string): string =>
  pathOf(segmentsOf(path).slice(0, -1));

/** `path` written the way the backend writes a full name: its names joined by one space. */
export const fullNameOf = (path: string): string => segmentsOf(path).join(' ');

/** Exact, but for surrounding whitespace. Never digit-normalised: the backend stores Latin digits
 * (R5), and a check that also accepted Persian ones would let a wrongly stored «۰.۴۲» pass. */
export const sameTreeText = (a: string, b: string): boolean =>
  a.trim() === b.trim();

/**
 * Whether `code` is one a folder or product can be given today: two digits, «01» to «99» (issue
 * #148). Anything else the Gherkin states («7», «002», «tmp-1», «CAT6-01») is a code from before the
 * automatic ones, which only the test stack's legacy doors can still store.
 */
export const isTwoDigitCode = (code: string): boolean =>
  /^(0[1-9]|[1-9][0-9])$/.test(code);

/** The codes a «… با کدهای "02 › 03 › 04"» / «… با کد کامل "02/03/04/01"» phrase lists. */
export const codesOf = (codes: string): string[] =>
  codes.includes(SEPARATOR)
    ? segmentsOf(codes)
    : codes.split('/').map((code) => code.trim());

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

/**
 * Whether `product` is the one `nameOrPath` names: its full name is the path's names joined by a
 * space. A product read before the backend reports full names falls back to its own name — the
 * same thing at the root, where every product outside product-tree.feature lives.
 *
 * A manually named product (issue #141) keeps a full name that is not its path's: «کابل شبکه › مس ›
 * 0.52 › UTP › کابل لگراند ویژه» names the product «کابل لگراند ویژه» filed in «… › UTP». It is
 * matched by its own name **in the path's folder**, which takes the folder list. Without
 * `folders`, a manual product matches only by its full name (a bare name such as «کابل لگراند
 * ویژه»), never by a path. `product-folder-records.ts#productsNamed` reads both.
 */
export const isTheProductNamed = (
  product: {
    name: string;
    fullName?: string | null;
    naming?: string;
    folderId?: string | null;
  },
  nameOrPath: string,
  folders?: FolderLink[],
): boolean => {
  if (sameTreeText(product.fullName ?? product.name, fullNameOf(nameOrPath))) {
    return true;
  }
  if (product.naming !== 'manual' || folders === undefined) {
    return false;
  }
  const folderId = folderIdAlong(folders, parentPathOf(nameOrPath));
  return (
    folderId !== undefined &&
    (product.folderId ?? null) === folderId &&
    sameTreeText(product.name, ownNameOf(nameOrPath))
  );
};
