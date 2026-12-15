import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppProduct } from '../../core/products/products-gateway';
import { aProduct, NETWORK_PRODUCT } from '../../core/products/testing/classification-fixtures';
import { ProductDetailsDialog, ProductDetailsDialogData } from './product-details-dialog';

/** «شبکه › UTP › مس › LEGRAND» (02/003/4/7). */
const legrand: AppProduct = aProduct({
  id: 'legrand',
  folderId: 'cu',
  name: 'LEGRAND',
  naming: 'manual',
  code: '7',
  fullName: 'شبکه UTP مس LEGRAND',
  fullCode: '02/003/4/7',
});

const MI_READ = {
  id: 'mi-1',
  miCode: 'MI-100',
  standardLength: 305,
  productId: 'legrand',
  productName: 'شبکه UTP مس LEGRAND',
  components: [],
  standardBomCount: 0,
  currentStandardBomId: null,
};

/** Opens the dialog and answers its MIs read with `mis` (none by default). */
async function setUp(data: Partial<ProductDetailsDialogData> = {}, mis: unknown[] = []) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MatDialogRef, useValue: { close } },
      {
        provide: MAT_DIALOG_DATA,
        useValue: { product: legrand, folderName: 'شبکه UTP مس', canManage: true, ...data },
      },
    ],
  });
  const fixture = TestBed.createComponent(ProductDetailsDialog);
  TestBed.inject(ApplicationRef).tick();
  TestBed.inject(HttpTestingController)
    .expectOne((request) => request.url === '/api/manufacturing-instructions')
    .flush({ items: mis });
  await fixture.whenStable();
  return { close, root: fixture.nativeElement as HTMLElement };
}

/** Each `dt` with the text of the `dd` after it. */
const facts = (root: HTMLElement): Record<string, string> =>
  Object.fromEntries(
    Array.from(root.querySelectorAll('dt')).map((term) => [
      term.textContent?.trim() ?? '',
      term.nextElementSibling?.textContent?.trim() ?? '',
    ]),
  );

const button = (root: HTMLElement, text: string) =>
  Array.from(root.querySelectorAll('button')).find(
    (candidate) => candidate.textContent?.trim() === text,
  );

describe('ProductDetailsDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('is titled «جزئیات محصول», the dialog’s accessible name', async () => {
    const { root } = await setUp();

    expect(root.querySelector('h2[mat-dialog-title]')?.textContent?.trim()).toBe('جزئیات محصول');
  });

  // An automatically named product has no name of its own.
  it('shows «-» for a product with no name of its own', async () => {
    const { root } = await setUp({ product: { ...legrand, name: '', fullName: 'شبکه UTP مس' } });

    expect(facts(root)['نام']).toBe('-');
  });

  it('shows the product’s names, codes and folder', async () => {
    const { root } = await setUp();

    expect(facts(root)).toEqual({
      'نام کامل': 'شبکه UTP مس LEGRAND',
      نام: 'LEGRAND',
      کد: '7',
      'کد کامل': '02/003/4/7',
      پوشه: 'شبکه UTP مس',
      'خانواده محصول': '-',
    });
  });

  // Issue #149.
  it('shows the family and the value of each attribute, in tree order', async () => {
    const { root } = await setUp({ product: NETWORK_PRODUCT });

    expect(facts(root)).toMatchObject({
      'خانواده محصول': 'کابل شبکه',
      'جنس هادی': 'مس',
      'مقطع هادی': '0.52',
      'نوع کابل': 'ساده',
      مارک: 'Legrand',
    });
    expect(Object.keys(facts(root)).slice(-5)).toEqual([
      'خانواده محصول',
      'جنس هادی',
      'مقطع هادی',
      'نوع کابل',
      'مارک',
    ]);
  });

  it('shows the full code left to right, isolated', async () => {
    const { root } = await setUp();

    const fullCode = Array.from(root.querySelectorAll('dt'))
      .find((term) => term.textContent?.trim() === 'کد کامل')
      ?.nextElementSibling?.querySelector('bdi');
    expect(fullCode?.getAttribute('dir')).toBe('ltr');
    expect(fullCode?.textContent?.trim()).toBe('02/003/4/7');
  });

  it('says «ریشه» for a product at the root, and «-» for codes not given yet', async () => {
    const { root } = await setUp({
      product: { ...legrand, folderId: null, code: null, fullCode: null },
      folderName: null,
    });

    expect(facts(root)).toMatchObject({ کد: '-', 'کد کامل': '-', پوشه: 'ریشه' });
  });

  // MI design: a product has no composition of its own; its MIs carry one each.
  it('lists the product’s MIs in a table «روش‌های تولید», each MI code with its standard length', async () => {
    const { root } = await setUp({}, [
      MI_READ,
      { ...MI_READ, id: 'mi-2', miCode: 'MI-200', standardLength: 500 },
    ]);

    const table = root.querySelector('table[aria-label="روش‌های تولید"]');
    const headers = Array.from(table?.querySelectorAll('th') ?? []).map((cell) =>
      cell.textContent?.trim(),
    );
    const rows = Array.from(table?.querySelectorAll('tbody tr') ?? []).map((row) =>
      Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent?.trim()),
    );
    expect(headers).toEqual(['کد MI', 'متراژ استاندارد']);
    expect(rows).toEqual([
      ['MI-100', '۳۰۵'],
      ['MI-200', '۵۰۰'],
    ]);
  });

  it('asks the API for this product’s MIs alone', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
        {
          provide: MAT_DIALOG_DATA,
          useValue: { product: legrand, folderName: null, canManage: false },
        },
      ],
    });
    TestBed.createComponent(ProductDetailsDialog);
    TestBed.inject(ApplicationRef).tick();

    const request = TestBed.inject(HttpTestingController).expectOne(
      (candidate) => candidate.url === '/api/manufacturing-instructions',
    );
    expect(request.request.params.get('productId')).toBe('legrand');
    request.flush({ items: [] });
  });

  it('says so when the product has no MI yet', async () => {
    const { root } = await setUp();

    expect(root.querySelector('table[aria-label="روش‌های تولید"]')).toBeNull();
    expect(root.textContent).toContain('برای این محصول هنوز روش تولیدی تعریف نشده است.');
  });

  it('offers «ویرایش» and «تعریف محصول مشابه», closing with what was chosen', async () => {
    const { close, root } = await setUp();

    button(root, 'ویرایش')?.click();
    expect(close).toHaveBeenLastCalledWith('edit');

    button(root, 'تعریف محصول مشابه')?.click();
    expect(close).toHaveBeenLastCalledWith('duplicate');
  });

  it('offers neither to a role that may not write products', async () => {
    const { root } = await setUp({ canManage: false });

    expect(button(root, 'ویرایش')).toBeUndefined();
    expect(button(root, 'تعریف محصول مشابه')).toBeUndefined();
  });

  it('closes with nothing from «بستن», its only button of that name', async () => {
    const { close, root } = await setUp({ canManage: false });

    const closeButtons = Array.from(root.querySelectorAll('button')).filter(
      (candidate) =>
        candidate.textContent?.trim() === 'بستن' || candidate.getAttribute('aria-label') === 'بستن',
    );
    expect(closeButtons).toHaveLength(1);
    closeButtons[0].click();

    expect(close).toHaveBeenCalledWith(undefined);
  });
});
