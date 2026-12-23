import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppProformaDetail, AppProformaInvoice } from '../../core/finance/proformas-gateway';
import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { ProformaConversionDialog } from './proforma-conversion-dialog';
import { ProformaUndoConversionDialog } from './proforma-undo-conversion-dialog';
import { PROPOSAL } from './testing/conversion-proposal';
import { AWAITING_PROFORMA } from './testing/proforma-detail';

const PROPOSAL_URL = '/api/finance/proformas/r1/invoices/inv-10347/conversion-proposal';
const CONVERSION_URL = '/api/finance/proformas/r1/invoices/inv-10347/conversion';
const UNDO_URL = '/api/finance/proformas/r1/invoices/inv-10347/conversion-undo';

const APPROVED: AppProformaDetail = {
  ...AWAITING_PROFORMA,
  status: 'approved',
  approvalDate: '2026-12-03',
  version: 7,
  allowedMoves: ['step-back', 'void', 'close'],
};

const INVOICE: AppProformaInvoice = {
  reference: 'inv-10347',
  number: '10347',
  date: '2026-12-23',
  amountForProforma: 20000000,
  totalAmount: 24000000,
  linked: true,
  status: 'not-converted',
  canConvert: true,
  canUndo: false,
  returns: [],
};

const problem = (type: string, status: number) => ({
  type: `https://my-api-doc.dev/problems/${type}`,
  title: type,
  status,
});

/** A flushed answer resolves the submission a macrotask later; then the view settles. */
async function settle(fixture: { whenStable(): Promise<unknown> }): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
}

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

function render<T>(component: Type<T>, invoice: AppProformaInvoice = INVOICE) {
  const close = vi.fn();
  const changed = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideJalaliDateAdapter(),
      { provide: MAT_DIALOG_DATA, useValue: { proforma: APPROVED, invoice, changed } },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(component);
  TestBed.inject(ApplicationRef).tick();
  const root = fixture.nativeElement as HTMLElement;
  const httpMock = TestBed.inject(HttpTestingController);

  const button = (name: string, scope: ParentNode = root) =>
    [...scope.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => (candidate.getAttribute('aria-label') ?? text(candidate)) === name,
    );
  const groupName = (element: HTMLElement) =>
    element.getAttribute('aria-label') ?? text(element.querySelector(':scope > legend'));
  const groups = () =>
    [...root.querySelectorAll<HTMLElement>('fieldset')].map((element) => groupName(element));
  const group = (name: string) =>
    [...root.querySelectorAll<HTMLElement>('fieldset')].find(
      (candidate) => groupName(candidate) === name,
    );
  /** The `input`/`textarea` of the form field labelled exactly `label` inside `scope`. */
  const field = (label: string, scope: ParentNode = root) =>
    [...scope.querySelectorAll<HTMLElement>('mat-form-field')]
      .find(
        (formField) => text(formField.querySelector('mat-label')).replace(/\s*\*$/, '') === label,
      )
      ?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea') ?? null;
  const facts = (scope: ParentNode = root) => {
    const list = scope.querySelector('dl');
    const terms = [...(list?.querySelectorAll('dt') ?? [])].map(text);
    const values = [...(list?.querySelectorAll('dd') ?? [])].map(text);
    return terms.map((term, index) => [term, values[index]]);
  };

  return {
    fixture,
    root,
    close,
    changed,
    httpMock,
    button,
    groups,
    group,
    field,
    facts,
    async type(input: HTMLInputElement | HTMLTextAreaElement | null, value: string) {
      input!.value = value;
      input!.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    },
    async click(name: string) {
      button(name)!.click();
      await fixture.whenStable();
    },
  };
}

async function withProposal(proposal: object = PROPOSAL) {
  const dialog = render(ProformaConversionDialog);
  dialog.httpMock.expectOne({ method: 'GET', url: PROPOSAL_URL }).flush(proposal);
  await settle(dialog.fixture);
  return dialog;
}

describe('ProformaConversionDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('is titled by the invoice and reads the proposal, a progress bar meanwhile', async () => {
    const dialog = render(ProformaConversionDialog);

    expect(text(dialog.root.querySelector('h2'))).toBe('تبدیل فاکتور 10347 به تعهد قطعی');
    expect(dialog.root.querySelector('[role="progressbar"]')).not.toBeNull();

    dialog.httpMock.expectOne({ method: 'GET', url: PROPOSAL_URL }).flush(PROPOSAL);
    await settle(dialog.fixture);

    expect(dialog.root.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('states the invoice’s amount, the prepayment share and what is convertible as one list', async () => {
    const { facts } = await withProposal();

    expect(facts()).toEqual([
      ['مبلغ برای این پیش‌فاکتور (ریال)', '۲۰٬۰۰۰٬۰۰۰'],
      ['سهم پیش‌پرداخت (ریال)', '۶٬۰۰۰٬۰۰۰'],
      ['مانده سهم پیش‌پرداخت پیش از این فاکتور (ریال)', '۳۰٬۰۰۰٬۰۰۰'],
      ['مبلغ قابل تبدیل (ریال)', '۱۴٬۰۰۰٬۰۰۰'],
    ]);
  });

  it('offers one group per firm row and per active forecast, named by its term', async () => {
    const { groups } = await withProposal();

    expect(groups()).toEqual([
      'تعهد قطعی قسط 1',
      'تعهد قطعی قسط 2',
      'کاهش پیش‌بینی قسط 1',
      'کاهش پیش‌بینی قسط 2',
    ]);
  });

  it('fills each firm row with the proposed amount and due date, its methods as text', async () => {
    const { group, field } = await withProposal();
    const row = group('تعهد قطعی قسط 1')!;

    expect(field('مبلغ (ریال)', row)?.value).toBe('۷٬۰۰۰٬۰۰۰');
    expect(field('سررسید', row)?.value).not.toBe('');
    expect(text(row)).toContain('روش پرداخت: نقد/واریز، چک');
  });

  it('shows each forecast’s amount now and what it is left with, as the shrink is typed', async () => {
    const { group, field, type } = await withProposal();
    const row = group('کاهش پیش‌بینی قسط 1')!;

    expect(text(row)).toContain('مبلغ فعلی ۳۵٬۰۰۰٬۰۰۰');
    expect(text(row)).toContain('مبلغ پس از کاهش ۲۸٬۰۰۰٬۰۰۰');
    expect(field('کاهش (ریال)', row)?.value).toBe('۷٬۰۰۰٬۰۰۰');
    expect(field('تاریخ مانده', row)?.value).not.toBe('');

    await type(field('کاهش (ریال)', row), '10000000');

    expect(text(row)).toContain('مبلغ پس از کاهش ۲۵٬۰۰۰٬۰۰۰');
  });

  it('keeps both totals live, against the amount they must reach', async () => {
    const { root, group, field, type } = await withProposal();
    /** The totals' `<dt>`/`<dd>` pairs — the dialog's second list, after the proposal's facts. */
    const totals = () => {
      const list = root.querySelectorAll('dl')[1];
      const values = [...list.querySelectorAll('dd')].map(text);
      return [...list.querySelectorAll('dt')].map((term, index) => [text(term), values[index]]);
    };

    expect(totals()).toEqual([
      ['جمع تعهد قطعی', '۱۴٬۰۰۰٬۰۰۰ از ۱۴٬۰۰۰٬۰۰۰'],
      ['جمع کاهش پیش‌بینی', '۱۴٬۰۰۰٬۰۰۰ از ۱۴٬۰۰۰٬۰۰۰'],
    ]);

    await type(field('مبلغ (ریال)', group('تعهد قطعی قسط 1')), '10000000');
    await type(field('کاهش (ریال)', group('کاهش پیش‌بینی قسط 2')), '0');

    expect(totals()).toEqual([
      ['جمع تعهد قطعی', '۱۷٬۰۰۰٬۰۰۰ از ۱۴٬۰۰۰٬۰۰۰'],
      ['جمع کاهش پیش‌بینی', '۷٬۰۰۰٬۰۰۰ از ۱۴٬۰۰۰٬۰۰۰'],
    ]);
  });

  it('groups a firm amount as it is typed, and the total and what is sent follow', async () => {
    const dialog = await withProposal();
    const amount = dialog.field('مبلغ (ریال)', dialog.group('تعهد قطعی قسط 1'));

    await dialog.type(amount, '28000000');

    expect(amount!.value).toBe('۲۸٬۰۰۰٬۰۰۰');
    expect(text(dialog.root.querySelectorAll('dl')[1])).toContain('۳۵٬۰۰۰٬۰۰۰ از ۱۴٬۰۰۰٬۰۰۰');

    await dialog.type(dialog.field('دلیل'), 'توافق با مشتری');
    await dialog.click('تبدیل');
    const request = dialog.httpMock.expectOne(CONVERSION_URL);
    expect(request.request.body.firm[0].amount).toBe(28000000);
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle(dialog.fixture);
  });

  it('groups a shrink as it is typed, and what the forecast is left with follows', async () => {
    const { group, field, type } = await withProposal();
    const row = group('کاهش پیش‌بینی قسط 1')!;

    await type(field('کاهش (ریال)', row), '1000000');

    expect(field('کاهش (ریال)', row)!.value).toBe('۱٬۰۰۰٬۰۰۰');
    expect(text(row)).toContain('مبلغ پس از کاهش ۳۴٬۰۰۰٬۰۰۰');
  });

  it('converts as proposed with the proposal’s version and invoice amount, no reason, then closes', async () => {
    const dialog = await withProposal();

    await dialog.click('تبدیل');

    const request = dialog.httpMock.expectOne({ method: 'POST', url: CONVERSION_URL });
    expect(request.request.body).toEqual({
      expectedVersion: 7,
      expectedInvoiceAmount: 20000000,
      firm: [
        { termPosition: 2, amount: 7000000, dueDate: '2027-01-22' },
        { termPosition: 3, amount: 7000000, dueDate: '2027-02-21' },
      ],
      shrinks: [
        { obligationId: 'o-1', shrink: 7000000, remainderDueDate: '2027-01-25' },
        { obligationId: 'o-2', shrink: 7000000, remainderDueDate: '2027-02-24' },
      ],
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle(dialog.fixture);

    expect(dialog.close).toHaveBeenCalledWith(true);
  });

  it('asks why once an amount differs from the proposal, sending nothing until told', async () => {
    const dialog = await withProposal();
    await dialog.type(dialog.field('مبلغ (ریال)', dialog.group('تعهد قطعی قسط 1')), '8000000');
    await dialog.type(dialog.field('مبلغ (ریال)', dialog.group('تعهد قطعی قسط 2')), '6000000');

    await dialog.click('تبدیل');

    dialog.httpMock.expectNone(CONVERSION_URL);
    expect(text(dialog.root.querySelector('mat-error'))).toBe('دلیل را بنویسید.');

    await dialog.type(dialog.field('دلیل'), '  مشتری قسط اول را بیشتر می دهد ');
    await dialog.click('تبدیل');

    const request = dialog.httpMock.expectOne(CONVERSION_URL);
    expect(request.request.body.reason).toBe('مشتری قسط اول را بیشتر می دهد');
    expect(request.request.body.firm.map((row: { amount: number }) => row.amount)).toEqual([
      8000000, 6000000,
    ]);
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle(dialog.fixture);
  });

  it('says what a firm amount or a shrink lacks under its field, sending nothing', async () => {
    const dialog = await withProposal();
    await dialog.type(dialog.field('مبلغ (ریال)', dialog.group('تعهد قطعی قسط 1')), '');
    await dialog.type(dialog.field('کاهش (ریال)', dialog.group('کاهش پیش‌بینی قسط 1')), '40000000');
    await dialog.type(dialog.field('دلیل'), 'آزمایش');

    await dialog.click('تبدیل');

    dialog.httpMock.expectNone(CONVERSION_URL);
    expect([...dialog.root.querySelectorAll('mat-error')].map(text)).toEqual([
      'مبلغ را وارد کنید.',
      'هیچ پیش‌بینی ای نمی تواند کمتر از صفر شود.',
    ]);
  });

  it('shows a refusal in its alert and stays open', async () => {
    const dialog = await withProposal();
    await dialog.type(dialog.field('مبلغ (ریال)', dialog.group('تعهد قطعی قسط 1')), '10000000');
    await dialog.type(dialog.field('دلیل'), 'توافق با مشتری');
    await dialog.click('تبدیل');

    dialog.httpMock
      .expectOne(CONVERSION_URL)
      .flush(problem('conversion-firm-total-mismatch', 400), {
        status: 400,
        statusText: 'Bad Request',
      });
    await settle(dialog.fixture);

    expect(text(dialog.root.querySelector('[role="alert"]'))).toBe(
      'جمع تعهدات قطعی باید با مبلغ قابل تبدیل برابر باشد.',
    );
    expect(dialog.close).not.toHaveBeenCalled();
  });

  // Finance area 3b: the invoice is already owed through terms of its own.
  it('says an invoice has terms of its own, stays open and reads nothing again', async () => {
    const dialog = await withProposal();
    await dialog.click('تبدیل');

    dialog.httpMock
      .expectOne(CONVERSION_URL)
      .flush(problem('invoice-has-own-terms', 409), { status: 409, statusText: 'Conflict' });
    await settle(dialog.fixture);

    expect(text(dialog.root.querySelector('[role="alert"]'))).toBe(
      'این فاکتور شرایط تسویه جداگانه دارد؛ ابتدا آن را در «فاکتورهای بدون پیش‌فاکتور» اصلاح یا حذف کنید.',
    );
    expect(dialog.close).not.toHaveBeenCalled();
    dialog.httpMock.expectNone(PROPOSAL_URL);
  });

  it('reads the proposal again when Nosa changed the invoice’s amount, and has the page read again', async () => {
    const dialog = await withProposal();
    await dialog.click('تبدیل');

    dialog.httpMock
      .expectOne(CONVERSION_URL)
      .flush(problem('invoice-amount-changed', 409), { status: 409, statusText: 'Conflict' });
    const reread = await vi.waitFor(() => {
      TestBed.inject(ApplicationRef).tick();
      return dialog.httpMock.expectOne({ method: 'GET', url: PROPOSAL_URL });
    });
    reread.flush({
      ...PROPOSAL,
      invoice: { ...PROPOSAL.invoice, amountForProforma: 16000000 },
      convertible: 10000000,
      version: 8,
    });
    await settle(dialog.fixture);

    expect(dialog.changed).toHaveBeenCalled();
    expect(text(dialog.root.querySelector('[role="alert"]'))).toBe(
      'مبلغ این فاکتور برای این پیش‌فاکتور در نوسا تغییر کرده است؛ پیشنهاد را دوباره ببینید.',
    );
    expect(dialog.facts()[3]).toEqual(['مبلغ قابل تبدیل (ریال)', '۱۰٬۰۰۰٬۰۰۰']);

    await dialog.click('تبدیل');
    const request = dialog.httpMock.expectOne(CONVERSION_URL);
    expect(request.request.body).toMatchObject({
      expectedVersion: 8,
      expectedInvoiceAmount: 16000000,
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle(dialog.fixture);
  });

  it('says why the invoice can’t be converted when the proposal is refused, with nothing to send', async () => {
    const dialog = render(ProformaConversionDialog);

    dialog.httpMock
      .expectOne(PROPOSAL_URL)
      .flush(problem('invoice-already-converted', 409), { status: 409, statusText: 'Conflict' });
    await settle(dialog.fixture);

    expect(text(dialog.root.querySelector('[role="alert"]'))).toBe(
      'این فاکتور قبلاً برای این پیش‌فاکتور تبدیل شده است.',
    );
    expect(dialog.groups()).toEqual([]);
    expect(dialog.button('تبدیل')?.disabled).toBe(true);
  });
});

describe('ProformaUndoConversionDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  const CONVERTED: AppProformaInvoice = {
    ...INVOICE,
    status: 'converted',
    canConvert: false,
    canUndo: true,
  };

  async function undoDialog() {
    const dialog = render(ProformaUndoConversionDialog, CONVERTED);
    await dialog.fixture.whenStable();
    return dialog;
  }

  it('is titled by the invoice and asks why', async () => {
    const dialog = await undoDialog();

    expect(text(dialog.root.querySelector('h2'))).toBe('برگشت تبدیل فاکتور 10347');
    expect(dialog.field('دلیل')).not.toBeNull();
  });

  it('asks for a reason before sending anything', async () => {
    const dialog = await undoDialog();

    await dialog.click('ثبت');

    dialog.httpMock.expectNone(UNDO_URL);
    expect(text(dialog.root.querySelector('mat-error'))).toBe('دلیل را بنویسید.');
  });

  it('undoes it with the page’s version and the reason, then closes', async () => {
    const dialog = await undoDialog();
    await dialog.type(dialog.field('دلیل'), 'مبلغ فاکتور در نوسا اصلاح می شود');

    await dialog.click('ثبت');

    const request = dialog.httpMock.expectOne({ method: 'POST', url: UNDO_URL });
    expect(request.request.body).toEqual({
      expectedVersion: 7,
      reason: 'مبلغ فاکتور در نوسا اصلاح می شود',
    });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle(dialog.fixture);

    expect(dialog.close).toHaveBeenCalledWith(true);
  });

  it('says someone else changed the pro-forma, has the page read again and sends no more', async () => {
    const dialog = await undoDialog();
    await dialog.type(dialog.field('دلیل'), 'فاکتور اشتباه بود');
    await dialog.click('ثبت');

    dialog.httpMock
      .expectOne(UNDO_URL)
      .flush(problem('proforma-changed', 409), { status: 409, statusText: 'Conflict' });
    await settle(dialog.fixture);

    expect(text(dialog.root.querySelector('[role="alert"]'))).toContain(
      'توسط کاربر دیگری تغییر کرده است',
    );
    expect(dialog.changed).toHaveBeenCalled();
    expect(dialog.button('ثبت')?.disabled).toBe(true);
  });

  it('shows any other refusal in its alert', async () => {
    const dialog = await undoDialog();
    await dialog.type(dialog.field('دلیل'), 'فاکتور اشتباه بود');
    await dialog.click('ثبت');

    dialog.httpMock
      .expectOne(UNDO_URL)
      .flush(problem('proforma-not-approved', 409), { status: 409, statusText: 'Conflict' });
    await settle(dialog.fixture);

    expect(text(dialog.root.querySelector('[role="alert"]'))).toBe('این پیش‌فاکتور تأییدشده نیست.');
  });
});
