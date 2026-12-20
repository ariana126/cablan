import { matchesSearch } from '../i18n/search-normalizer';
import { AppManufacturingInstruction } from '../manufacturing-instructions/manufacturing-instructions-gateway';
import { AppProductFolder } from './product-folders-gateway';
import { folderNames, productTreePath, withDescendants } from './product-tree';
import { AppProduct } from './products-gateway';
import { compareTreeNodeCodes } from './tree-node-code';

/** What the tree narrows the product list to. */
export type ProductBranch =
  | { readonly kind: 'all' }
  | { readonly kind: 'folder'; readonly folderId: string }
  /** The products from before families (issue #149), which sit in no folder. */
  | { readonly kind: 'unclassified' };

export const ALL_PRODUCTS: ProductBranch = { kind: 'all' };
export const UNCLASSIFIED_PRODUCTS: ProductBranch = { kind: 'unclassified' };

/** Where a search and the filters look while a branch is chosen. */
export type ProductScope = 'branch' | 'all';

/** The chosen values of each filter, by its key: `FAMILY_FILTER`, `MI_FILTER` or an attribute's id. */
export type ProductFilters = Readonly<Record<string, readonly string[] | undefined>>;

export const FAMILY_FILTER = 'family';
export const MI_FILTER = 'mi';

/** A filter with the values to choose from. */
export interface ProductFilterField {
  readonly key: string;
  readonly label: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
}

/** What the visitor narrowed the list by. */
export interface ProductListView {
  readonly branch: ProductBranch;
  readonly query: string;
  readonly scope: ProductScope;
  readonly filters: ProductFilters;
}

export interface ProductRow {
  readonly product: AppProduct;
  /** The names of the folders it is filed in, from the root; empty at the root. */
  readonly path: readonly string[];
  /** `undefined` while the MIs are unknown — a failed read is not "has none". */
  readonly miCodes: readonly string[] | undefined;
}

export type ProductSortColumn = 'fullName' | 'fullCode' | 'miCount';

export interface ProductSort {
  readonly active: ProductSortColumn;
  readonly direction: 'asc' | 'desc';
}

export const isUnclassified = ({ familyId }: AppProduct): boolean => familyId === null;

export function productRows(
  products: readonly AppProduct[],
  folders: readonly AppProductFolder[],
  mis: readonly AppManufacturingInstruction[] | undefined,
): ProductRow[] {
  const miCodesOf = new Map<string, string[]>();
  for (const { productId, miCode } of mis ?? []) {
    miCodesOf.set(productId, [...(miCodesOf.get(productId) ?? []), miCode]);
  }
  const paths = new Map<string | null, string[]>();
  const pathOf = (folderId: string | null): string[] => {
    const path = paths.get(folderId) ?? folderNames(folders, folderId);
    paths.set(folderId, path);
    return path;
  };
  return products.map((product) => ({
    product,
    path: pathOf(product.folderId),
    miCodes: mis === undefined ? undefined : (miCodesOf.get(product.id) ?? []),
  }));
}

/** Whether a search or a filter is on. */
export function isRestricted({
  query,
  filters,
}: Pick<ProductListView, 'query' | 'filters'>): boolean {
  return query.trim() !== '' || Object.values(filters).some((values) => values !== undefined);
}

/**
 * The rows of the chosen branch that match the search and every filter. The scope «تمام محصولات»
 * makes the search and the filters look outside the branch; alone it widens nothing.
 */
export function rowsInView(
  rows: readonly ProductRow[],
  folders: readonly AppProductFolder[],
  view: ProductListView,
): ProductRow[] {
  const everywhere = view.scope === 'all' && isRestricted(view);
  const inBranch = everywhere ? () => true : branchMembership(view.branch, folders);
  return rows.filter(
    (row) =>
      inBranch(row.product) && matchesQuery(row, view.query) && matchesFilters(row, view.filters),
  );
}

function branchMembership(
  branch: ProductBranch,
  folders: readonly AppProductFolder[],
): (product: AppProduct) => boolean {
  if (branch.kind === 'all') {
    return () => true;
  }
  if (branch.kind === 'unclassified') {
    return isUnclassified;
  }
  const inside = withDescendants(folders, branch.folderId);
  return ({ folderId }) => folderId !== null && inside.has(folderId);
}

function matchesQuery({ product, miCodes = [] }: ProductRow, query: string): boolean {
  return [product.fullName, product.fullCode ?? '', ...miCodes].some((text) =>
    matchesSearch(text, query),
  );
}

/** Several values of one filter are alternatives; different filters add up. */
function matchesFilters({ product, miCodes }: ProductRow, filters: ProductFilters): boolean {
  return Object.entries(filters).every(([key, chosen]) => {
    if (chosen === undefined) {
      return true;
    }
    if (key === FAMILY_FILTER) {
      return product.familyId !== null && chosen.includes(product.familyId);
    }
    if (key === MI_FILTER) {
      return miCodes === undefined || chosen.includes(miCodes.length > 0 ? 'with' : 'without');
    }
    return product.attributes.some(
      ({ attributeId, valueId }) => attributeId === key && chosen.includes(valueId),
    );
  });
}

const byLabel = (a: { label: string }, b: { label: string }): number =>
  a.label.localeCompare(b.label, 'fa', { numeric: true });

/**
 * The filters, each offering the values products really have: the family, having an MI — with
 * nothing to choose while the MIs are unknown — then the attributes, those nearer the root first.
 */
export function filterFields(
  products: readonly AppProduct[],
  misKnown: boolean,
): ProductFilterField[] {
  const families = new Map<string, string>();
  const attributes = new Map<
    string,
    { label: string; depth: number; values: Map<string, string> }
  >();
  for (const { familyId, familyName, attributes: values } of products) {
    if (familyId !== null) {
      families.set(familyId, familyName ?? '');
    }
    for (const [depth, { attributeId, attributeName, valueId, valueName }] of values.entries()) {
      const attribute = attributes.get(attributeId) ?? {
        label: attributeName,
        depth,
        values: new Map<string, string>(),
      };
      attribute.depth = Math.min(attribute.depth, depth);
      attribute.values.set(valueId, valueName);
      attributes.set(attributeId, attribute);
    }
  }
  const options = (values: ReadonlyMap<string, string>) =>
    Array.from(values, ([value, label]) => ({ value, label })).sort(byLabel);

  return [
    { key: FAMILY_FILTER, label: 'خانواده محصول', options: options(families) },
    {
      key: MI_FILTER,
      label: 'روش تولید (MI)',
      options: misKnown
        ? [
            { value: 'with', label: 'دارای روش تولید' },
            { value: 'without', label: 'فاقد روش تولید' },
          ]
        : [],
    },
    ...Array.from(attributes, ([key, attribute]) => ({ key, ...attribute }))
      .sort((a, b) => a.depth - b.depth || byLabel(a, b))
      .map(({ key, label, values }) => ({ key, label, options: options(values) })),
  ];
}

/** The chosen values that can still be chosen: one no product has any more would hide every product
 * behind a filter nobody could read. */
export function liveFilters(
  filters: ProductFilters,
  fields: readonly ProductFilterField[],
): ProductFilters {
  return Object.fromEntries(
    fields.flatMap(({ key, options }) => {
      const live = (filters[key] ?? []).filter((chosen) =>
        options.some(({ value }) => value === chosen),
      );
      return live.length > 0 ? [[key, live] as const] : [];
    }),
  );
}

/** The branch, or the root once it holds no product any more or is gone. */
export function liveBranch(
  branch: ProductBranch,
  folders: readonly AppProductFolder[],
  products: readonly AppProduct[],
): ProductBranch {
  return products.some(branchMembership(branch, folders)) &&
    (branch.kind !== 'folder' || folders.some(({ id }) => id === branch.folderId))
    ? branch
    : ALL_PRODUCTS;
}

/** Sorted by one column, ties in tree order. A product without a code of the tree comes last in
 * either direction. */
export function sortProductRows(
  rows: readonly ProductRow[],
  { active, direction }: ProductSort,
): ProductRow[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (active === 'fullName') {
      return (
        sign *
          a.product.fullName.localeCompare(b.product.fullName, 'fa', {
            numeric: true,
          }) || compareFullCodes(a.product.fullCode, b.product.fullCode)
      );
    }
    if (active === 'miCount') {
      return (
        sign * ((a.miCodes?.length ?? 0) - (b.miCodes?.length ?? 0)) ||
        compareFullCodes(a.product.fullCode, b.product.fullCode)
      );
    }
    const [left, right] = [a.product.fullCode, b.product.fullCode];
    return (
      Number(isOutsideTree(left)) - Number(isOutsideTree(right)) ||
      sign * compareFullCodes(left, right)
    );
  });
}

const isOutsideTree = (fullCode: string | null): boolean =>
  fullCode === null || fullCode.startsWith('TMP-');

/** Level by level, as the tree orders siblings. */
function compareFullCodes(a: string | null, b: string | null): number {
  if (a === null || b === null) {
    return compareTreeNodeCodes(a, b);
  }
  const [left, right] = [a.split('/'), b.split('/')];
  for (let level = 0; level < Math.min(left.length, right.length); level += 1) {
    const order = compareTreeNodeCodes(left[level], right[level]);
    if (order !== 0) {
      return order;
    }
  }
  return left.length - right.length;
}

/** The page asked for, or the last one that still has rows. */
export function pageOf(requested: number, rowCount: number, pageSize: number): number {
  return Math.min(requested, Math.max(0, Math.ceil(rowCount / pageSize) - 1));
}

/** A family and the values of its first attributes, in tree order. */
export type BranchClassification = Pick<AppProduct, 'attributes'> & { readonly familyId: string };

/**
 * What a product registered in this branch has in common with the ones already there: a folder is a
 * family or one of its values, so any product below it tells them. Nothing outside a folder.
 */
export function classificationOf(
  branch: ProductBranch,
  folders: readonly AppProductFolder[],
  products: readonly AppProduct[],
): BranchClassification | undefined {
  if (branch.kind !== 'folder') {
    return undefined;
  }
  const inBranch = branchMembership(branch, folders);
  const product = products.find((candidate) => candidate.familyId !== null && inBranch(candidate));
  if (product === undefined || product.familyId === null) {
    return undefined;
  }
  // The family's own folder is the first level; each attribute is one more.
  const depth = productTreePath(folders, branch.folderId).length - 1;
  return { familyId: product.familyId, attributes: product.attributes.slice(0, depth) };
}
