import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, expect, it, vi } from 'vitest';

import { OfferDialog, OfferDialogData } from './offer-dialog';

const DATA: OfferDialogData = {
  question:
    'روش تولید با موفقیت ثبت شد. آیا می‌خواهید برای این روش تولید آنالیز استاندارد تعریف کنید؟',
  acceptLabel: 'بله، تعریف آنالیز استاندارد',
};

function setUp() {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: MatDialogRef, useValue: { close } },
      { provide: MAT_DIALOG_DATA, useValue: DATA },
    ],
  });
  const fixture = TestBed.createComponent(OfferDialog);
  return { fixture, close, root: fixture.nativeElement as HTMLElement };
}

function button(root: HTMLElement, name: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll('button')).find(
    (candidate) => candidate.textContent?.trim() === name,
  );
}

describe('OfferDialog', () => {
  it('asks its question as the dialog’s title', async () => {
    const { fixture, root } = setUp();
    await fixture.whenStable();

    const title = root.querySelector('[mat-dialog-title]');
    expect(title?.textContent?.trim()).toBe(DATA.question);
  });

  it('offers exactly two plain buttons, declining then accepting', async () => {
    const { fixture, root } = setUp();
    await fixture.whenStable();

    const buttons = Array.from(root.querySelectorAll('button'));
    expect(buttons.map((candidate) => candidate.textContent?.trim())).toEqual([
      'خیر',
      DATA.acceptLabel,
    ]);
    expect(buttons.every((candidate) => candidate.type === 'button')).toBe(true);
  });

  it('closes with true when accepted', async () => {
    const { fixture, root, close } = setUp();
    await fixture.whenStable();

    button(root, DATA.acceptLabel)?.click();

    expect(close).toHaveBeenCalledWith(true);
  });

  it('closes with false when declined', async () => {
    const { fixture, root, close } = setUp();
    await fixture.whenStable();

    button(root, 'خیر')?.click();

    expect(close).toHaveBeenCalledWith(false);
  });
});
