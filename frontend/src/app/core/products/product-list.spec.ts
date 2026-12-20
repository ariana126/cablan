import { describe, expect, it } from 'vitest';

import { AppManufacturingInstruction } from '../manufacturing-instructions/manufacturing-instructions-gateway';
import { AppProductFolder } from './product-folders-gateway';
import {
  ALL_PRODUCTS,
  classificationOf,
  FAMILY_FILTER,
  filterFields,
  isRestricted,
  liveBranch,
  liveFilters,
  MI_FILTER,
  pageOf,
  ProductBranch,
  productRows,
  ProductSort,
  rowsInView,
  sortProductRows,
  UNCLASSIFIED_PRODUCTS,
} from './product-list';
import { AppProduct } from './products-gateway';
import { aProduct } from './testing/classification-fixtures';

const folder = (id: string, parentId: string | null, name: string): AppProductFolder => ({
  id,
  parentId,
  name,
  code: '01',
  fullName: name,
  fullCode: '01',
});

const folders = [
  folder('net', null, 'شبکه'),
  folder('utp', 'net', 'UTP'),
  folder('utp-cu', 'utp', 'مس'),
  folder('ftp', 'net', 'FTP'),
  folder('ftp-cu', 'ftp', 'مس'),
  folder('coax', null, 'کواکسیال'),
  folder('coax-cu', 'coax', 'مس'),
];

const classified = (
  id: string,
  folderId: string,
  fullName: string,
  fullCode: string,
  family: 'net' | 'coax',
  values: Record<string, string>,
): AppProduct =>
  aProduct({
    id,
    folderId,
    fullName,
    fullCode,
    familyId: family,
    familyName: family === 'net' ? 'شبکه' : 'کواکسیال',
    attributes: Object.entries(values).map(([attributeId, valueName]) => ({
      attributeId,
      attributeName: attributeId === 'conductor' ? 'جنس هادی' : 'ساختار کابل',
      valueId: valueName,
      valueName,
    })),
  });

const UTP = classified('utp-1', 'utp-cu', 'شبکه UTP مس', '01/01/01/01', 'net', {
  structure: 'UTP',
  conductor: 'مس',
});
const FTP = classified('ftp-1', 'ftp-cu', 'شبکه FTP مس', '01/02/01/01', 'net', {
  structure: 'FTP',
  conductor: 'مس',
});
const COAX = classified('coax-1', 'coax-cu', 'کواکسیال مس', '02/01/01', 'coax', {
  conductor: 'مس',
});
const NYY = aProduct({ id: 'nyy', fullName: 'کابل NYY *', fullCode: 'TMP-1' });
const products = [UTP, FTP, COAX, NYY];

const mi = (miCode: string, productId: string): AppManufacturingInstruction => ({
  id: miCode,
  miCode,
  standardLength: 500,
  productId,
  productName: '',
  productCode: null,
  components: [],
  standardBomCount: 0,
  currentStandardBomId: null,
});
const mis = [mi('MI-100', 'utp-1'), mi('MI-200', 'utp-1'), mi('MI-300', 'ftp-1')];

const rows = productRows(products, folders, mis);
const EVERYTHING = { branch: ALL_PRODUCTS, query: '', scope: 'branch', filters: {} } as const;
const inView = (view: Partial<Parameters<typeof rowsInView>[2]>): string[] =>
  rowsInView(rows, folders, { ...EVERYTHING, ...view }).map(({ product }) => product.id);
const inFolder = (folderId: string): ProductBranch => ({ kind: 'folder', folderId });

describe('productRows', () => {
  it('gives each product its path and its number of MIs', () => {
    expect(rows[0]).toEqual({
      product: UTP,
      path: ['شبکه', 'UTP', 'مس'],
      miCodes: ['MI-100', 'MI-200'],
    });
    expect(rows[3]).toEqual({ product: NYY, path: [], miCodes: [] });
  });

  it('does not claim a product has no MI while the MIs are unknown', () => {
    expect(productRows([UTP], folders, undefined)[0].miCodes).toBeUndefined();
  });
});

describe('rowsInView', () => {
  it.each([
    ['everything at the root, unclassified products included', ALL_PRODUCTS, 4],
    ['a folder’s products at any depth', inFolder('net'), 2],
    ['a deeper folder’s own', inFolder('utp'), 1],
    ['the unclassified ones alone', UNCLASSIFIED_PRODUCTS, 1],
  ] as const)('shows %s', (_case, branch, count) => {
    expect(inView({ branch })).toHaveLength(count);
  });

  it.each([
    ['FTP', ['ftp-1']],
    ['02/01', ['ftp-1', 'coax-1']],
    ['mi-300', ['ftp-1']],
    ['MI-۲۰۰', ['utp-1']],
    ['فیبر', []],
  ])('finds «%s» in the full name, the full code or an MI code', (query, expected) => {
    expect(inView({ query })).toEqual(expected);
  });

  it('searches and filters the chosen branch, or every product once the scope says so', () => {
    const branch = inFolder('net');

    expect(inView({ branch, query: 'مس' })).toEqual(['utp-1', 'ftp-1']);
    expect(inView({ branch, query: 'مس', scope: 'all' })).toEqual(['utp-1', 'ftp-1', 'coax-1']);
    expect(inView({ branch, filters: { conductor: ['مس'] }, scope: 'all' })).toHaveLength(3);
  });

  it('never widens a branch that is neither searched nor filtered', () => {
    expect(inView({ branch: inFolder('coax'), scope: 'all', query: '  ' })).toEqual(['coax-1']);
  });

  it('filters by an attribute wherever it stands in the tree, values being alternatives', () => {
    expect(inView({ filters: { conductor: ['مس'] } })).toEqual(['utp-1', 'ftp-1', 'coax-1']);
    expect(inView({ filters: { structure: ['UTP', 'FTP'] } })).toEqual(['utp-1', 'ftp-1']);
  });

  it('adds different filters up', () => {
    expect(inView({ filters: { conductor: ['مس'], structure: ['UTP'] } })).toEqual(['utp-1']);
    expect(inView({ filters: { [FAMILY_FILTER]: ['coax'] } })).toEqual(['coax-1']);
  });

  it('filters by having an MI', () => {
    expect(inView({ filters: { [MI_FILTER]: ['with'] } })).toEqual(['utp-1', 'ftp-1']);
    expect(inView({ filters: { [MI_FILTER]: ['without'] } })).toEqual(['coax-1', 'nyy']);
    expect(inView({ filters: { [MI_FILTER]: ['with', 'without'] } })).toHaveLength(4);
  });
});

describe('filterFields', () => {
  it('offers the family, having an MI and each attribute, nearest the root first', () => {
    expect(filterFields(products, true)).toEqual([
      {
        key: FAMILY_FILTER,
        label: 'خانواده محصول',
        options: [
          { value: 'net', label: 'شبکه' },
          { value: 'coax', label: 'کواکسیال' },
        ],
      },
      {
        key: MI_FILTER,
        label: 'روش تولید (MI)',
        options: [
          { value: 'with', label: 'دارای روش تولید' },
          { value: 'without', label: 'فاقد روش تولید' },
        ],
      },
      { key: 'conductor', label: 'جنس هادی', options: [{ value: 'مس', label: 'مس' }] },
      {
        key: 'structure',
        label: 'ساختار کابل',
        options: [
          { value: 'FTP', label: 'FTP' },
          { value: 'UTP', label: 'UTP' },
        ],
      },
    ]);
  });

  it('has nothing to choose for MIs while they are unknown', () => {
    expect(filterFields(products, false)[1]).toEqual({
      key: MI_FILTER,
      label: 'روش تولید (MI)',
      options: [],
    });
  });
});

describe('liveFilters', () => {
  it('drops a value no product has any more, and the filter with its last one', () => {
    const fields = filterFields(products, true);

    expect(liveFilters({ structure: ['UTP', 'gone'], brand: ['x'] }, fields)).toEqual({
      structure: ['UTP'],
    });
  });

  it('does not filter by MIs that could not be read', () => {
    expect(liveFilters({ [MI_FILTER]: ['without'] }, filterFields(products, false))).toEqual({});
  });
});

describe('isRestricted', () => {
  it('says whether a search or a filter is on', () => {
    expect(isRestricted({ query: ' ', filters: {} })).toBe(false);
    expect(isRestricted({ query: 'a', filters: {} })).toBe(true);
    expect(isRestricted({ query: '', filters: { x: ['1'] } })).toBe(true);
  });
});

describe('liveBranch', () => {
  it('keeps a branch that still holds products', () => {
    expect(liveBranch(inFolder('net'), folders, products)).toEqual(inFolder('net'));
    expect(liveBranch(UNCLASSIFIED_PRODUCTS, folders, products)).toEqual(UNCLASSIFIED_PRODUCTS);
  });

  it.each([
    ['a folder that no longer exists', inFolder('gone'), products],
    ['an emptied folder', inFolder('coax'), [UTP]],
    ['the unclassified products once there are none', UNCLASSIFIED_PRODUCTS, [UTP]],
  ])('falls back to the root for %s', (_case, branch, left) => {
    expect(liveBranch(branch, folders, left)).toEqual(ALL_PRODUCTS);
  });
});

describe('sortProductRows', () => {
  const ids = (sort: ProductSort, of = rows): string[] =>
    sortProductRows(of, sort).map(({ product }) => product.id);

  it('orders full codes as the tree does, the temporary ones last either way', () => {
    const temporary = ['TMP-10', 'TMP-2'].map((fullCode) => aProduct({ id: fullCode, fullCode }));
    const coded = productRows(
      [...temporary, aProduct({ id: '-', fullCode: null }), COAX, UTP],
      [],
      [],
    );

    expect(ids({ active: 'fullCode', direction: 'asc' }, coded)).toEqual([
      'utp-1',
      'coax-1',
      '-',
      'TMP-2',
      'TMP-10',
    ]);
    expect(ids({ active: 'fullCode', direction: 'desc' }, coded).slice(0, 2)).toEqual([
      'coax-1',
      'utp-1',
    ]);
  });

  it('puts a folder’s own code before the codes below it', () => {
    const coded = productRows(
      [aProduct({ id: 'deep', fullCode: '01/02/01' }), aProduct({ id: 'own', fullCode: '01/02' })],
      [],
      [],
    );
    expect(ids({ active: 'fullCode', direction: 'asc' }, coded)).toEqual(['own', 'deep']);
  });

  it('orders by the number of MIs, equal ones by code', () => {
    expect(ids({ active: 'miCount', direction: 'desc' })).toEqual([
      'utp-1',
      'ftp-1',
      'coax-1',
      'nyy',
    ]);
  });

  it('orders names in Persian collation, numbers by value', () => {
    const named = productRows(
      ['کابل 10', 'کابل 2', 'سیم'].map((fullName) => aProduct({ id: fullName, fullName })),
      [],
      [],
    );
    expect(ids({ active: 'fullName', direction: 'asc' }, named)).toEqual([
      'سیم',
      'کابل 2',
      'کابل 10',
    ]);
  });
});

describe('pageOf', () => {
  it('is the page asked for, or the last that still has rows', () => {
    expect(pageOf(1, 30, 25)).toBe(1);
    expect(pageOf(1, 25, 25)).toBe(0);
    expect(pageOf(3, 0, 25)).toBe(0);
  });
});

describe('classificationOf', () => {
  it('reads a folder’s family and values off any product below it', () => {
    expect(classificationOf(inFolder('ftp'), folders, products)).toEqual({
      familyId: 'net',
      attributes: [FTP.attributes[0]],
    });
    expect(classificationOf(inFolder('coax'), folders, products)).toEqual({
      familyId: 'coax',
      attributes: [],
    });
  });

  it('has nothing to choose beforehand outside a folder', () => {
    expect(classificationOf(ALL_PRODUCTS, folders, products)).toBeUndefined();
    expect(classificationOf(UNCLASSIFIED_PRODUCTS, folders, products)).toBeUndefined();
  });
});
