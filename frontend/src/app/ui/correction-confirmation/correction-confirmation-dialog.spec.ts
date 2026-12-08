import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Observable, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import {
  CorrectionConfirmationDialog,
  CorrectionConfirmationDialogData,
} from './correction-confirmation-dialog';

const squeeze = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim() ?? '';

const IMPACT = 'این اصلاح روی ۱ آنالیز استاندارد اثر می‌گذارد.';

/** `settle: false` for a read still in flight — it holds `whenStable()` until it answers. */
async function setUp(impact?: Observable<string>, settle = true) {
  const close = vi.fn();
  const data: CorrectionConfirmationDialogData = {
    message: 'این اطلاعات در ۱ محصول («کابل NYY») استفاده شده است.',
    ...(impact ? { impact } : {}),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: MatDialogRef, useValue: { close } },
      { provide: MAT_DIALOG_DATA, useValue: data },
    ],
  });
  const fixture = TestBed.createComponent(CorrectionConfirmationDialog);
  if (settle) {
    await fixture.whenStable();
  } else {
    TestBed.inject(ApplicationRef).tick();
  }
  const root = fixture.nativeElement as HTMLElement;
  const button = (text: string) =>
    Array.from(root.querySelectorAll('button')).find(
      (candidate) => squeeze(candidate.textContent) === text,
    );
  return { fixture, root, close, button };
}

describe('CorrectionConfirmationDialog', () => {
  it('is titled «اعمال در اطلاعات و سوابق مرتبط», the dialog’s accessible name', async () => {
    const { root } = await setUp();

    expect(squeeze(root.querySelector('h2[mat-dialog-title]')?.textContent)).toBe(
      'اعمال در اطلاعات و سوابق مرتبط',
    );
  });

  it('says where the record is used', async () => {
    const { root } = await setUp();

    expect(root.textContent).toContain('این اطلاعات در ۱ محصول («کابل NYY») استفاده شده است.');
  });

  it('closes with true on «تایید»', async () => {
    const { button, close } = await setUp();

    button('تایید')?.click();

    expect(close).toHaveBeenCalledWith(true);
  });

  it('closes with false on «انصراف»', async () => {
    const { button, close } = await setUp();

    button('انصراف')?.click();

    expect(close).toHaveBeenCalledWith(false);
  });

  // Issue #147: an MI's correction first says which records it touches.
  describe('with the records a correction affects', () => {
    it('says them, beside the message', async () => {
      const { root } = await setUp(of(IMPACT));

      expect(squeeze(root.textContent)).toContain(IMPACT);
      expect(root.textContent).toContain('این اطلاعات در ۱ محصول («کابل NYY») استفاده شده است.');
    });

    it('shows it is loading them, with both answers already offered', async () => {
      const impact = new Subject<string>();
      const { fixture, root, button } = await setUp(impact, false);

      expect(root.querySelector('mat-progress-bar')?.getAttribute('aria-label')).toBe(
        'در حال بارگذاری سوابق اثرپذیر',
      );
      expect(button('تایید')?.disabled).toBe(false);
      expect(button('انصراف')?.disabled).toBe(false);

      impact.next(IMPACT);
      impact.complete();
      await fixture.whenStable();

      expect(root.querySelector('mat-progress-bar')).toBeNull();
      expect(squeeze(root.textContent)).toContain(IMPACT);
    });

    it('says, without alarm, when they could not be read — and still lets it be answered', async () => {
      const { root, button, close } = await setUp(throwError(() => new Error('offline')));

      expect(root.querySelector('[role="alert"]')).toBeNull();
      expect(squeeze(root.querySelector('.dialog-notice')?.textContent)).toBe(
        'فهرست سوابقی که این اصلاح روی آن‌ها اثر می‌گذارد بارگذاری نشد. همچنان می‌توانید تایید یا انصراف دهید.',
      );

      button('تایید')?.click();
      expect(close).toHaveBeenCalledWith(true);
    });
  });
});
