import { describe, expect, it } from 'vitest';

import { AppProductFolder } from '../../core/products/product-folders-gateway';
import { folderIdOf, folderOptions, folderValueOf, ROOT_FOLDER } from './folder-options';

const folders: AppProductFolder[] = [
  { id: 'f2', parentId: 'f1', name: 'UTP', code: '003', fullName: 'شبکه UTP', fullCode: '02/003' },
  { id: 'f1', parentId: null, name: 'شبکه', code: '02', fullName: 'شبکه', fullCode: '02' },
  { id: 'f3', parentId: null, name: 'کواکسیال', code: '05', fullName: 'کواکسیال', fullCode: '05' },
];

describe('folderOptions', () => {
  it('offers «ریشه» first, then every folder by its full name, findable by its full code', () => {
    expect(folderOptions(folders)).toEqual([
      { value: ROOT_FOLDER, label: 'ریشه' },
      { value: 'f1', label: 'شبکه', searchTerms: ['02'] },
      { value: 'f2', label: 'شبکه UTP', searchTerms: ['02/003'] },
      { value: 'f3', label: 'کواکسیال', searchTerms: ['05'] },
    ]);
  });

  it('leaves out the folders it is told to', () => {
    expect(folderOptions(folders, new Set(['f1', 'f2'])).map((option) => option.label)).toEqual([
      'ریشه',
      'کواکسیال',
    ]);
  });
});

describe('folderIdOf / folderValueOf', () => {
  it('reads the root, and an emptied picker, as no folder', () => {
    expect(folderIdOf(ROOT_FOLDER)).toBeNull();
    expect(folderIdOf('')).toBeNull();
    expect(folderIdOf('f1')).toBe('f1');
  });

  it('shows no folder as the root', () => {
    expect(folderValueOf(null)).toBe(ROOT_FOLDER);
    expect(folderValueOf('f1')).toBe('f1');
  });
});
