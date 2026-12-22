import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import { AppSalesPlanEntry } from '../../core/finance/sales-plan-gateway';
import { SalesPlanEntriesDialog } from './sales-plan-entries-dialog';
import { SALES_PLAN } from './testing/sales-plan';

const ENTRIES = SALES_PLAN.entries as AppSalesPlanEntry[];

const text = (element: Element | null | undefined): string =>
  element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

async function open(entries: readonly AppSalesPlanEntry[]) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: MAT_DIALOG_DATA, useValue: { title: 'وصول‌شده · دی ۱۴۰۵', entries } },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(SalesPlanEntriesDialog);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const table = root.querySelector('table[aria-label="جزئیات"]')!;
  return {
    fixture,
    root,
    close,
    headers: [...table.querySelectorAll('thead th')].map(text),
    rows: () =>
      [...table.querySelectorAll('tbody tr')].map((row) =>
        [...row.querySelectorAll('td')].map(text),
      ),
  };
}

describe('SalesPlanEntriesDialog', () => {
  it('lists the figure’s records, «—» for what one lacks', async () => {
    const { root, headers, rows } = await open([ENTRIES[1], ENTRIES[2], ENTRIES[4]]);

    expect(text(root.querySelector('h2'))).toBe('وصول‌شده · دی ۱۴۰۵');
    expect(headers).toEqual(['تاریخ', 'مشتری', 'شرح', 'وضعیت چک', 'مبلغ', 'تخصیص‌نیافته']);
    expect(rows()).toEqual([
      ['۱۴۰۵/۱۰/۳۰', 'پناهنده', 'واریز به ملت', '—', '۵٬۰۰۰٬۰۰۰', '—'],
      ['۱۴۰۵/۱۱/۰۲', 'الکتریک پارس', 'چک 594227', 'واگذارشده', '۸٬۰۰۰٬۰۰۰', '۸٬۰۰۰٬۰۰۰'],
      ['۱۴۰۵/۱۱/۰۵', 'نامشخص', 'قسط 1 · 1405090801', '—', '۲۸٬۰۰۰٬۰۰۰', '—'],
    ]);
  });

  it('links a receipt to its customer’s account and an obligation to its pro-forma', async () => {
    const { root } = await open([ENTRIES[0], ENTRIES[3]]);

    expect([...root.querySelectorAll('table a')].map((link) => link.getAttribute('href'))).toEqual([
      '/finance/customer-accounts/02%2F1%2F002',
      '/finance/proformas/20-1405090801',
    ]);
  });

  it('links an invoice’s own obligation to the invoice', async () => {
    const { root } = await open([
      { ...ENTRIES[3], proformaReference: null, invoiceReference: 'inv-10800' },
    ]);

    expect(root.querySelector('table a')?.getAttribute('href')).toBe('/finance/invoices/inv-10800');
  });

  it('counts and totals every record, not only the page shown', async () => {
    const many = Array.from({ length: 25 }, () => ({ ...ENTRIES[1], amount: 1000 }));
    const { root, rows } = await open(many);

    expect(rows()).toHaveLength(20);
    expect(root.querySelector('mat-paginator')).not.toBeNull();
    expect(text(root)).toContain('۲۵ مورد، جمع ۲۵٬۰۰۰ ریال');
  });

  it('closes once one of its links leads away', async () => {
    const { close, root } = await open([ENTRIES[0]]);
    expect(close).not.toHaveBeenCalled();

    root.querySelector<HTMLAnchorElement>('table a')!.click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toContain('customer-accounts'));

    expect(close).toHaveBeenCalled();
  });
});
