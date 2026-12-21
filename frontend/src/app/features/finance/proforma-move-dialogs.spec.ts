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

const PROFORMA: AppProformaDetail = {
  reference: 'r1',
  number: '1405090801',
  date: '2026-11-29',
  validUntil: '2026-12-11',
  customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
  finalAmount: 165920000,
  status: 'awaiting',
  approvalDate: null,
  flags: [],
  allowedMoves: ['approve', 'void'],
  history: [],
  version: 0,
  nosaPaymentMethod: null,
  nosaDescription: null,
  settlementTerms: null,
  deliveries: [],
  obligations: [],
  invoices: [],
};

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

  async function opened(move = 'void') {
    const dialog = render(ProformaReasonDialog, { proforma: PROFORMA, move });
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
        { type: 'https://my-api-doc.dev/problems/proforma-move-not-allowed', status: 409 },
        { status: 409, statusText: 'Conflict' },
      );
    await settle(dialog.fixture);

    expect(text(dialog.root.querySelector('[role="alert"]'))).toContain(
      'این تغییر وضعیت در وضعیت فعلی پیش‌فاکتور مجاز نیست.',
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
