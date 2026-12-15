import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, expect, it, vi } from 'vitest';

import { ProductChange } from '../../core/products/classification-change';
import { ProductChangesDialog } from './product-changes-dialog';
import { CHANGE } from './testing/unconfirmed-change';

const squeeze = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim() ?? '';

async function setUp(changes: ProductChange[] = [CHANGE]) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: MatDialogRef, useValue: { close } },
      { provide: MAT_DIALOG_DATA, useValue: { changes } },
    ],
  });
  const fixture = TestBed.createComponent(ProductChangesDialog);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const button = (text: string) =>
    Array.from(root.querySelectorAll('button')).find(
      (candidate) => squeeze(candidate.textContent) === text,
    );
  return { root, close, button, text: squeeze(root.textContent) };
}

describe('ProductChangesDialog', () => {
  it('names each product and what becomes different about it, and nothing else', async () => {
    const { root, text } = await setUp();

    expect(squeeze(root.querySelector('h2')?.textContent)).toBe('تایید تغییر محصولات');
    expect(text).toContain('کابل شبکه مس 0.52 Legrand');
    expect(Array.from(root.querySelectorAll('dd')).map((dd) => squeeze(dd.textContent))).toEqual([
      'کابل شبکه مسی 0.52 Legrand',
      'کابل شبکه › مسی › 0.52 › ساده › Legrand',
    ]);
  });

  it('counts the names, paths and codes that change, and says a manual name stays', async () => {
    const { root, text } = await setUp([
      CHANGE,
      { ...CHANGE, id: 'p2', newFullName: CHANGE.fullName, newFullCode: '01/02', inUse: false },
    ]);

    expect(text).toContain('این تغییر روی ۲ محصول اثر می‌گذارد.');
    expect(
      Array.from(root.querySelectorAll('.effects li')).map((li) => squeeze(li.textContent)),
    ).toEqual([
      'نام کامل ۱ محصول تغییر می‌کند.',
      'مسیر ۲ محصول تغییر می‌کند.',
      'کد کامل ۱ محصول تغییر می‌کند.',
      'نام محصولاتی که نام دستی دارند تغییر نمی‌کند.',
    ]);
  });

  it('warns that the records of a product in use change too, and only then', async () => {
    expect((await setUp()).text).toContain('در همهٔ اطلاعات و سوابق مرتبط هم اعمال می‌شود');
    TestBed.resetTestingModule();
    expect((await setUp([{ ...CHANGE, inUse: false }])).text).not.toContain('سوابق مرتبط');
  });

  it('answers with its two buttons', async () => {
    const { button, close } = await setUp();

    button('انصراف')?.click();
    button('تایید و اعمال')?.click();

    expect(close.mock.calls).toEqual([[false], [true]]);
  });
});
