import { describe, expect, it } from 'vitest';

import { AppProductFolder } from './product-folders-gateway';
import { AppProduct } from './products-gateway';
import {
  buildProductTree,
  descendantFolderIds,
  filterProductTree,
  ProductTreeFolder,
  ProductTreeNode,
  productTreeFolders,
} from './product-tree';

function folder(
  id: string,
  parentId: string | null,
  name: string,
  code: string,
  fullName: string,
  fullCode: string,
): AppProductFolder {
  return { id, parentId, name, code, fullName, fullCode };
}

function product(
  id: string,
  folderId: string | null,
  name: string,
  code: string | null,
  fullName: string,
  fullCode: string | null,
): AppProduct {
  return { id, folderId, name, naming: 'path', code, fullName, fullCode };
}

/** product-tree.feature's search outline: «شبکه › UTP › مس › LEGRAND» (02/03/04/07) and
 * «کواکسیال › RG6» (05/01), plus two root products still waiting for a code, «کابل NYY» (tmp-1) and «کابل NYM»
 * (tmp-2). */
const FOLDERS = [
  folder('f-net', null, 'شبکه', '02', 'شبکه', '02'),
  folder('f-utp', 'f-net', 'UTP', '03', 'شبکه UTP', '02/03'),
  folder('f-cu', 'f-utp', 'مس', '04', 'شبکه UTP مس', '02/03/04'),
  folder('f-coax', null, 'کواکسیال', '05', 'کواکسیال', '05'),
  folder('f-empty', null, 'خالی', '09', 'خالی', '09'),
];

const PRODUCTS = [
  product('p-legrand', 'f-cu', 'LEGRAND', '07', 'شبکه UTP مس LEGRAND', '02/03/04/07'),
  product('p-rg6', 'f-coax', 'RG6', '01', 'کواکسیال RG6', '05/01'),
  product('p-nyy', null, 'کابل NYY', 'tmp-1', 'کابل NYY', 'tmp-1'),
  product('p-nym', null, 'کابل NYM', 'tmp-2', 'کابل NYM', 'tmp-2'),
];

/** Each node as its own name, children nested under it. */
type Shape = string | Readonly<Record<string, Shape[]>>;

function shapeOf(nodes: readonly ProductTreeNode[]): Shape[] {
  return nodes.map((node) =>
    node.kind === 'folder' ? { [node.name]: shapeOf(node.children) } : node.name,
  );
}

describe('buildProductTree', () => {
  it('nests folders and products under their parents, by code, «tmp» codes last', () => {
    const tree = buildProductTree(FOLDERS, PRODUCTS);

    expect(shapeOf(tree)).toEqual([
      { شبکه: [{ UTP: [{ مس: ['LEGRAND'] }] }] },
      { کواکسیال: ['RG6'] },
      { خالی: [] },
      'کابل NYY',
      'کابل NYM',
    ]);
  });

  it('lists folders and products under one folder together, by code', () => {
    const tree = buildProductTree(FOLDERS, [
      ...PRODUCTS,
      product('p-cca', 'f-utp', 'CCA', '05', 'شبکه UTP CCA', '02/03/05'),
      product('p-ccs', 'f-utp', 'CCS', '01', 'شبکه UTP CCS', '02/03/01'),
    ]);

    const utp = (tree[0] as ProductTreeFolder).children[0];
    expect(shapeOf([utp])).toEqual([{ UTP: ['CCS', { مس: ['LEGRAND'] }, 'CCA'] }]);
  });

  it('keys folders and products apart, so a folder and a product sharing an id never collide', () => {
    const tree = buildProductTree(
      [folder('1', null, 'شبکه', '02', 'شبکه', '02')],
      [product('1', null, 'کابل', '9', 'کابل', '9')],
    );

    expect(tree.map((node) => node.key)).toEqual(['folder:1', 'product:1']);
  });

  it('shows a product whose folder it was not given at the root rather than losing it', () => {
    const tree = buildProductTree([], [product('p', 'gone', 'LEGRAND', '7', 'X LEGRAND', '1/7')]);

    expect(shapeOf(tree)).toEqual(['LEGRAND']);
  });

  // Issue #141: a path-named product with no closing phrase has no name of its own.
  it('names a product with no name of its own by its full name', () => {
    const tree = buildProductTree(
      [folder('f-cu', null, 'مس', '4', 'مس', '4')],
      [product('p-cu', 'f-cu', '', '1', 'مس', '4/1')],
    );

    expect(shapeOf(tree)).toEqual([{ مس: ['مس'] }]);
  });

  it('breaks a tie in codes by name, a product with no name of its own by the full name it is shown by', () => {
    const tree = buildProductTree(
      [folder('f-cu', null, 'مس', '4', 'مس', '4')],
      [
        product('p-cu', 'f-cu', '', null, 'مس', null),
        product('p-a', 'f-cu', 'الف', null, 'مس الف', null),
      ],
    );

    expect(shapeOf(tree)).toEqual([{ مس: ['الف', 'مس'] }]);
  });
});

describe('filterProductTree', () => {
  const tree = buildProductTree(FOLDERS, PRODUCTS);

  it.each([
    ['LEGRAND', [{ شبکه: [{ UTP: [{ مس: ['LEGRAND'] }] }] }]],
    ['UTP مس', [{ شبکه: [{ UTP: [{ مس: ['LEGRAND'] }] }] }]],
    ['03/04', [{ شبکه: [{ UTP: [{ مس: ['LEGRAND'] }] }] }]],
    ['RG6', [{ کواکسیال: ['RG6'] }]],
    ['TMP', ['کابل NYY', 'کابل NYM']],
  ])(
    'keeps only the products matching «%s» by full name or full code, with their folders',
    (term, expected) => {
      expect(shapeOf(filterProductTree(tree, term))).toEqual(expected);
    },
  );

  it('never matches a folder on its own name or code', () => {
    expect(filterProductTree(tree, 'خالی')).toEqual([]);
    expect(filterProductTree(tree, '09')).toEqual([]);
  });

  it('folds letters and digits the way every search does', () => {
    expect(shapeOf(filterProductTree(tree, '۰۳/۰۴'))).toEqual([
      { شبکه: [{ UTP: [{ مس: ['LEGRAND'] }] }] },
    ]);
  });

  it('leaves the tree as it is for an empty or blank term', () => {
    expect(filterProductTree(tree, '')).toBe(tree);
    expect(filterProductTree(tree, '   ')).toBe(tree);
  });

  it('matches a product with no code yet by its full name alone', () => {
    const legacy = buildProductTree([], [product('p', null, 'کابل NYY', null, 'کابل NYY', null)]);

    expect(shapeOf(filterProductTree(legacy, 'NYY'))).toEqual(['کابل NYY']);
    expect(filterProductTree(legacy, 'null')).toEqual([]);
  });
});

describe('productTreeFolders', () => {
  it('lists every folder of a tree, depth first', () => {
    const tree = buildProductTree(FOLDERS, PRODUCTS);

    expect(productTreeFolders(tree).map((node) => node.name)).toEqual([
      'شبکه',
      'UTP',
      'مس',
      'کواکسیال',
      'خالی',
    ]);
  });
});

describe('descendantFolderIds', () => {
  it('answers a folder and every folder below it', () => {
    expect([...descendantFolderIds(FOLDERS, 'f-net')].sort()).toEqual(['f-cu', 'f-net', 'f-utp']);
    expect([...descendantFolderIds(FOLDERS, 'f-coax')]).toEqual(['f-coax']);
  });
});
