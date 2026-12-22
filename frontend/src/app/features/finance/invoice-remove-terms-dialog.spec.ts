import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { InvoiceRemoveTermsDialog } from './invoice-remove-terms-dialog';
import { INVOICE_WITH_TERMS } from './testing/invoice-detail';

const URL = '/api/finance/invoices/inv-10800/settlement-terms-removal';

function text(element: Element | null | undefined): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

async function render() {
  const close = vi.fn();
  const changed = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MAT_DIALOG_DATA, useValue: { invoice: INVOICE_WITH_TERMS, changed } },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(InvoiceRemoveTermsDialog);
  const root = fixture.nativeElement as HTMLElement;
  const httpMock = TestBed.inject(HttpTestingController);
  await fixture.whenStable();
  const submit = () => root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  return {
    root,
    httpMock,
    close,
    changed,
    submit,
    async send(reason: string) {
      const field = root.querySelector('textarea')!;
      field.value = reason;
      field.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      submit().click();
      await fixture.whenStable();
    },
    async refuse(type: string, status: number, extra: object = {}) {
      httpMock
        .expectOne(URL)
        .flush(
          { type: `https://my-api-doc.dev/problems/${type}`, status, ...extra },
          { status, statusText: 'x' },
        );
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    },
  };
}

describe('InvoiceRemoveTermsDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('is titled «حذف شرایط تسویه» and asks a reason, «انصراف» before «ثبت»', async () => {
    const { root } = await render();

    expect(text(root.querySelector('h2'))).toBe('حذف شرایط تسویه');
    expect(text(root.querySelector('mat-label'))).toBe('دلیل');
    expect([...root.querySelectorAll('mat-dialog-actions button')].map(text)).toEqual([
      'انصراف',
      'ثبت',
    ]);
  });

  it('sends nothing for a blank reason', async () => {
    const { root, httpMock, send } = await render();

    await send('   ');

    httpMock.expectNone(URL);
    expect(text(root.querySelector('mat-error'))).toBe('دلیل را بنویسید.');
  });

  it('sends the version seen and the reason trimmed, then closes', async () => {
    const { httpMock, close, send } = await render();

    await send(' اشتباه ثبت شد ');
    const request = httpMock.expectOne({ method: 'POST', url: URL });
    expect(request.request.body).toEqual({ expectedVersion: 3, reason: 'اشتباه ثبت شد' });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await vi.waitFor(() => expect(close).toHaveBeenCalledWith(true));
  });

  it('names what is settled in its alert, has the page read again and stays open', async () => {
    const { root, close, changed, submit, send, refuse } = await render();

    await send('اشتباه ثبت شد');
    await refuse('obligation-settled', 409, { obligations: ['قسط 1 فاکتور 10800'] });

    expect(text(root.querySelector('[role="alert"]'))).toBe(
      'تعهد «قسط 1 فاکتور 10800» تسویه شده است؛ ابتدا تخصیص‌های آن را برگردانید.',
    );
    expect(close).not.toHaveBeenCalled();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(submit().disabled).toBe(false);
  });

  it('has the page read again when someone else wrote the terms, and sends no more', async () => {
    const { changed, submit, send, refuse } = await render();

    await send('اشتباه ثبت شد');
    await refuse('invoice-agreement-changed', 409);

    expect(changed).toHaveBeenCalledTimes(1);
    expect(submit().disabled).toBe(true);
  });
});
