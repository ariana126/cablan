import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppProformaDetail } from '../../core/finance/proformas-gateway';
import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { ProformaApprovalDialog } from './proforma-approval-dialog';
import { ProformaReasonDialog } from './proforma-reason-dialog';
import { AWAITING_PROFORMA } from './testing/proforma-detail';
import { AN_ENDING } from './testing/proforma-link';

const PROFORMA = AWAITING_PROFORMA;

/** A flushed answer resolves the submission a macrotask later; then the view settles. */
async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
}

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

function render<T>(component: Type<T>, data: object) {
  const close = vi.fn();
  const statusChanged = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideJalaliDateAdapter(),
      { provide: MAT_DIALOG_DATA, useValue: { ...data, statusChanged } },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(component);
  const root = fixture.nativeElement as HTMLElement;
  const submit = async () => {
    [...root.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => text(button) === 'ثبت')
      ?.click();
    await fixture.whenStable();
  };
  return {
    fixture,
    root,
    close,
    statusChanged,
    submit,
    httpMock: TestBed.inject(HttpTestingController),
  };
}

describe('ProformaReasonDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  async function opened(move = 'void', proforma: AppProformaDetail = PROFORMA) {
    const dialog = render(ProformaReasonDialog, { proforma, move });
    await dialog.fixture.whenStable();
    return dialog;
  }

  async function typeReason(dialog: Awaited<ReturnType<typeof opened>>, reason: string) {
    const field = dialog.root.querySelector('textarea')!;
    field.value = reason;
    field.dispatchEvent(new Event('input'));
    await dialog.fixture.whenStable();
  }

  it('is titled by the move, with a «دلیل» textarea and «انصراف» / «ثبت»', async () => {
    const { root } = await opened('close');

    expect(text(root.querySelector('h2'))).toBe('مختومه کردن پیش‌فاکتور');
    const field = root.querySelector('textarea');
    expect(text(root.querySelector(`label[for="${field?.id}"]`))).toContain('دلیل');
    expect([...root.querySelectorAll('mat-dialog-actions button')].map(text)).toEqual([
      'انصراف',
      'ثبت',
    ]);
  });

  it('asks for a reason before sending anything, a run of spaces being none', async () => {
    const dialog = await opened();

    await typeReason(dialog, '   ');
    await dialog.submit();

    expect(text(dialog.root.querySelector('mat-error'))).toBe('دلیل را بنویسید.');
    expect(dialog.close).not.toHaveBeenCalled();
  });

  it('shows a refusal in its alert and stays open', async () => {
    const dialog = await opened();
    await typeReason(dialog, 'مشتری منصرف شد');
    await dialog.submit();

    dialog.httpMock
      .expectOne('/api/finance/proformas/r1/voiding')
      .flush(
        { type: 'https://my-api-doc.dev/problems/sales-data-unavailable', status: 503 },
        { status: 503, statusText: 'Service Unavailable' },
      );
    await settle(dialog.fixture);

    expect(text(dialog.root.querySelector('[role="alert"]'))).toContain(
      'اطلاعات نوسا در دسترس نیست. کمی بعد دوباره تلاش کنید.',
    );
    expect(dialog.close).not.toHaveBeenCalled();
    expect(dialog.statusChanged).not.toHaveBeenCalled();
  });

  it('tells the page to read again when someone else moved it, and sends nothing more', async () => {
    const dialog = await opened();
    await typeReason(dialog, 'مشتری منصرف شد');
    await dialog.submit();

    dialog.httpMock
      .expectOne('/api/finance/proformas/r1/voiding')
      .flush(
        { type: 'https://my-api-doc.dev/problems/proforma-status-changed', status: 409 },
        { status: 409, statusText: 'Conflict' },
      );
    await settle(dialog.fixture);

    expect(dialog.statusChanged).toHaveBeenCalledOnce();
    const submit = [...dialog.root.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => text(button) === 'ثبت',
    );
    expect(submit?.disabled).toBe(true);
  });

  it('closes with true once the move is taken', async () => {
    const dialog = await opened('reopen');
    await typeReason(dialog, 'اشتباه ثبت شده بود');
    await dialog.submit();

    dialog.httpMock
      .expectOne('/api/finance/proformas/r1/reopening')
      .flush(null, { status: 204, statusText: 'No Content' });
    await settle(dialog.fixture);

    expect(dialog.close).toHaveBeenCalledWith(true);
  });

  describe('what ending it does to its prepayment (finance area 7b)', () => {
    const CLOSING: AppProformaDetail = {
      ...PROFORMA,
      status: 'approved',
      endings: { void: { ...AN_ENDING, released: 0, toCredit: 20000000 }, close: AN_ENDING },
    };

    it.each([
      ['void', 'voiding', 20000000, 0],
      ['close', 'closure', 14000000, 24000000],
    ] as const)(
      'sends back what the %s dialog showed',
      async (move, route, expectedToCredit, expectedReleased) => {
        const dialog = await opened(move, CLOSING);
        expect(dialog.root.querySelector('table[aria-label="اثر بر پیش‌پرداخت"]')).not.toBeNull();
        await typeReason(dialog, 'مشتری منصرف شد');
        await dialog.submit();

        const request = dialog.httpMock.expectOne(`/api/finance/proformas/r1/${route}`);
        expect(request.request.body).toEqual({
          expectedStatus: 'approved',
          reason: 'مشتری منصرف شد',
          expectedToCredit,
          expectedReleased,
        });
        request.flush(null, { status: 204, statusText: 'No Content' });
        await settle(dialog.fixture);
      },
    );

    it('says nothing of money when none moves, and for a move that ends nothing', async () => {
      expect((await opened('void')).root.querySelector('table')).toBeNull();
      TestBed.resetTestingModule();
      expect((await opened('step-back', CLOSING)).root.querySelector('table')).toBeNull();
    });

    it.each(['proforma-ending-changed', 'proforma-cheque-bounced'])(
      'on %s has the page read again, drops the old figures and sends nothing more',
      async (type) => {
        const dialog = await opened('close', CLOSING);
        await typeReason(dialog, 'مشتری منصرف شد');
        await dialog.submit();
        dialog.httpMock
          .expectOne('/api/finance/proformas/r1/closure')
          .flush(
            { type: `https://my-api-doc.dev/problems/${type}`, status: 409 },
            { status: 409, statusText: 'Conflict' },
          );
        await settle(dialog.fixture);

        expect(dialog.statusChanged).toHaveBeenCalledOnce();
        expect(text(dialog.root.querySelector('[role="alert"]'))).not.toBe('');
        expect(dialog.root.querySelector('table')).toBeNull();
        expect(text(dialog.root)).not.toContain('به اعتبار مشتری');
        const submit = [...dialog.root.querySelectorAll<HTMLButtonElement>('button')].find(
          (button) => text(button) === 'ثبت',
        );
        expect(submit?.disabled).toBe(true);
      },
    );
  });
});

describe('ProformaApprovalDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  async function opened(proforma: AppProformaDetail = PROFORMA) {
    const dialog = render(ProformaApprovalDialog, { proforma });
    await dialog.fixture.whenStable();
    return dialog;
  }

  it('is titled «تأیید پیش‌فاکتور», its date field «تاریخ تأیید» with its calendar named for it', async () => {
    const { root } = await opened();

    expect(text(root.querySelector('h2'))).toBe('تأیید پیش‌فاکتور');
    expect(text(root.querySelector('mat-label'))).toBe('تاریخ تأیید');
    expect(root.querySelector('mat-datepicker-toggle button')?.getAttribute('aria-label')).toBe(
      'باز کردن تقویم تاریخ تأیید',
    );
  });

  it('refuses a day before the pro-forma’s own date without sending', async () => {
    const dialog = await opened({ ...PROFORMA, date: '2999-01-01' });

    await dialog.submit();

    expect(text(dialog.root.querySelector('mat-error'))).toBe(
      'تاریخ تأیید نمی تواند قبل از تاریخ پیش‌فاکتور باشد.',
    );
  });

  it('shows the API’s refusal in its alert', async () => {
    const dialog = await opened();
    await dialog.submit();

    dialog.httpMock
      .expectOne('/api/finance/proformas/r1/approval')
      .flush(
        { type: 'https://my-api-doc.dev/problems/proforma-expired', status: 409 },
        { status: 409, statusText: 'Conflict' },
      );
    await settle(dialog.fixture);

    expect(text(dialog.root.querySelector('[role="alert"]'))).toContain(
      'اعتبار این پیش‌فاکتور به پایان رسیده است',
    );
    expect(dialog.close).not.toHaveBeenCalled();
  });
});
