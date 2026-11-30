import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, expect, it, vi } from 'vitest';

import { AppProduct } from '../../core/products/products-gateway';
import { ProductDetailsDialog, ProductDetailsDialogData } from './product-details-dialog';

/** «شبکه › UTP › مس › LEGRAND» (02/003/4/7), two components, the second with two materials. */
const legrand: AppProduct = {
  id: 'legrand',
  folderId: 'cu',
  name: 'LEGRAND',
  naming: 'path',
  code: '7',
  fullName: 'شبکه UTP مس LEGRAND',
  fullCode: '02/003/4/7',
  components: [
    { id: 'c1', name: 'هادی', materials: [{ id: 'm1', name: 'مس' }] },
    {
      id: 'c2',
      name: 'عایق',
      materials: [
        { id: 'm2', name: 'PVC' },
        { id: 'm3', name: 'رنگدانه' },
      ],
    },
  ],
};

async function setUp(data: Partial<ProductDetailsDialogData> = {}) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: MatDialogRef, useValue: { close } },
      {
        provide: MAT_DIALOG_DATA,
        useValue: { product: legrand, folderName: 'شبکه UTP مس', canManage: true, ...data },
      },
    ],
  });
  const fixture = TestBed.createComponent(ProductDetailsDialog);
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

const components = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('ol[aria-label="اجزای محصول"] > li')).map((item) =>
    item.textContent?.replace(/\s+/g, ' ').trim(),
  );

describe('ProductDetailsDialog', () => {
  it('is titled «جزئیات محصول», the dialog’s accessible name', async () => {
    const { root } = await setUp();

    expect(root.querySelector('h2[mat-dialog-title]')?.textContent?.trim()).toBe('جزئیات محصول');
  });

  // Issue #141: a path-named product may close with no phrase, so it has no name of its own.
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
    });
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

  it('lists the components in order under «اجزا», each with its materials', async () => {
    const { root } = await setUp();

    expect(
      Array.from(root.querySelectorAll('h3')).map((heading) => heading.textContent?.trim()),
    ).toContain('اجزا');
    expect(components(root)).toEqual(['هادی مواد اولیه: مس', 'عایق مواد اولیه: PVC، رنگدانه']);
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
