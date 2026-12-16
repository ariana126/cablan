import { describe, expect, it } from 'vitest';

import { AppProductFolder } from './product-folders-gateway';
import {
  buildFolderTree,
  folderNames,
  ProductFolderNode,
  productTreePath,
  withDescendants,
} from './product-tree';
import { AppProduct } from './products-gateway';
import { aProduct } from './testing/classification-fixtures';

const folder = (
  id: string,
  parentId: string | null,
  name: string,
  code: string,
): AppProductFolder => ({ id, parentId, name, code, fullName: name, fullCode: code });

const product = (id: string, folderId: string | null): AppProduct => aProduct({ id, folderId });

const folders = [
  folder('coax', null, 'کواکسیال', '05'),
  folder('net', null, 'شبکه', '02'),
  folder('ftp', 'net', 'FTP', '04'),
  folder('utp', 'net', 'UTP', '03'),
  folder('cu', 'utp', 'مس', '01'),
];

/** «name:count» per folder, what is in it in brackets. */
const outline = (nodes: readonly ProductFolderNode[]): string =>
  nodes
    .map(
      ({ folder: { name }, productCount, children }) =>
        `${name}:${productCount}${children.length > 0 ? `[${outline(children)}]` : ''}`,
    )
    .join(' ');

describe('buildFolderTree', () => {
  it('nests the folders by code, each counting the products under it at any depth', () => {
    const products = [
      product('1', 'cu'),
      product('2', 'cu'),
      product('3', 'utp'),
      product('4', 'ftp'),
      product('5', 'coax'),
      product('6', null),
    ];

    expect(outline(buildFolderTree(folders, products))).toBe(
      'شبکه:4[UTP:3[مس:2] FTP:1] کواکسیال:1',
    );
  });

  it('shows a folder whose parent is not among them at the root, never loses it', () => {
    expect(outline(buildFolderTree([folder('x', 'gone', 'تنها', '01')], []))).toBe('تنها:0');
  });

  it('counts no product of a folder it does not know', () => {
    expect(outline(buildFolderTree([folders[0]], [product('1', 'gone')]))).toBe('کواکسیال:0');
  });
});

describe('productTreePath', () => {
  it('leads from the root down to the folder', () => {
    expect(productTreePath(folders, 'cu').map(({ id }) => id)).toEqual(['net', 'utp', 'cu']);
  });

  it('is empty for the root and for a folder that is not there', () => {
    expect(productTreePath(folders, null)).toEqual([]);
    expect(productTreePath(folders, 'gone')).toEqual([]);
  });

  it('gives the names a path is written with', () => {
    expect(folderNames(folders, 'cu')).toEqual(['شبکه', 'UTP', 'مس']);
  });
});

describe('withDescendants', () => {
  it('holds the folder and every folder below it', () => {
    expect([...withDescendants(folders, 'net')].sort()).toEqual(['cu', 'ftp', 'net', 'utp']);
  });
});
