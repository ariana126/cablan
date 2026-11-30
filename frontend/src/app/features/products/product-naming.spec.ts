import { describe, expect, it } from 'vitest';

import { AppProductFolder } from '../../core/products/product-folders-gateway';
import { NAMING_CHOICES, nameFieldLabel, nameForNaming, productFullName } from './product-naming';

const CU: AppProductFolder = {
  id: 'f-cu',
  parentId: 'f-utp',
  name: 'مس',
  code: '4',
  fullName: 'شبکه UTP مس',
  fullCode: '02/003/4',
};

describe('NAMING_CHOICES', () => {
  it('offers path naming first, then manual naming, in Persian', () => {
    expect(NAMING_CHOICES).toEqual([
      { value: 'path', label: 'بر اساس مسیر' },
      { value: 'manual', label: 'دستی' },
    ]);
  });
});

describe('nameFieldLabel', () => {
  it('calls the field the closing phrase in path naming and the full name in manual naming', () => {
    expect(nameFieldLabel('path')).toBe('عبارت تکمیلی');
    expect(nameFieldLabel('manual')).toBe('نام کامل');
  });
});

describe('productFullName', () => {
  it("joins the folder's names and the closing phrase with a space in path naming", () => {
    expect(productFullName('path', 'LEGRAND', CU)).toBe('شبکه UTP مس LEGRAND');
  });

  it("is the folder's names alone when the closing phrase is empty or blank", () => {
    expect(productFullName('path', '', CU)).toBe('شبکه UTP مس');
    expect(productFullName('path', '   ', CU)).toBe('شبکه UTP مس');
  });

  it('is the closing phrase alone at the root, and empty with no phrase there', () => {
    expect(productFullName('path', 'کابل NYY', undefined)).toBe('کابل NYY');
    expect(productFullName('path', '', undefined)).toBe('');
  });

  it('is the name as typed in manual naming, whatever the folder', () => {
    expect(productFullName('manual', 'کابل شبکه ویژه', CU)).toBe('کابل شبکه ویژه');
    expect(productFullName('manual', ' کابل ویژه ', undefined)).toBe('کابل ویژه');
  });
});

describe('nameForNaming', () => {
  it('starts manual naming from the full name path naming made, so the full name stays', () => {
    expect(nameForNaming('manual', 'LEGRAND', CU)).toBe('شبکه UTP مس LEGRAND');
    expect(nameForNaming('manual', '', CU)).toBe('شبکه UTP مس');
  });

  it("keeps a manual name's closing words as the phrase when it starts with the folder's names", () => {
    expect(nameForNaming('path', 'شبکه UTP مس LEGRAND', CU)).toBe('LEGRAND');
    expect(nameForNaming('path', 'شبکه UTP مس', CU)).toBe('');
  });

  it('keeps any other manual name as it is, as the phrase', () => {
    expect(nameForNaming('path', 'کابل شبکه ویژه', CU)).toBe('کابل شبکه ویژه');
    expect(nameForNaming('path', 'کابل NYY', undefined)).toBe('کابل NYY');
  });
});
