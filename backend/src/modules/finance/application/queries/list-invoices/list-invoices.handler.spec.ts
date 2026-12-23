import {
  accountSettling,
  bounced,
  cheque,
} from '@finance/application/support/account-fixtures';
import {
  ACCOUNT_NOW,
  accountWriteSources,
} from '@finance/application/support/account-write-sources';
import {
  INVOICE_10800,
  INVOICE_CUSTOMER,
  invoiceWithTerms,
  invoiceWithTermsRemoved,
} from '@finance/application/support/invoice-fixtures';
import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';

import { ListInvoicesHandler } from './list-invoices.handler';

function invoice(
  number: string,
  date: string,
  overrides: Partial<UnlinkedInvoice> = {},
): UnlinkedInvoice {
  return {
    ...INVOICE_10800,
    reference: `inv-${number}`,
    number,
    date: CalendarDate.fromString(date),
    ...overrides,
  };
}

function makeSut() {
  const fakes = accountWriteSources();
  const sut = new ListInvoicesHandler(
    fakes.salesDocuments,
    fakes.startDates,
    fakes.agreements,
    fakes.accounts,
    fakes.statuses,
    fakes.accounts,
  );
  return { sut, ...fakes };
}

describe('ListInvoicesHandler', () => {
  it('lists an invoice no pro-forma stands behind, without terms, for its unlinked part', async () => {
    const { sut, salesDocuments } = makeSut();
    const partly = invoice('10801', '2026-12-25', {
      amount: 10_000_000n,
      totalAmount: 40_000_000n,
    });
    salesDocuments.leavesUnlinked(partly);

    expect(await sut.execute()).toEqual([
      {
        reference: 'inv-10801',
        invoice: partly,
        status: 'without-terms',
        stillOwed: null,
        flags: [],
      },
    ]);
  });

  it('keeps those with terms that are wholly linked, gone or before the start date, flagged; newest first, those not in the sales data last', async () => {
    const { sut, salesDocuments, agreements } = makeSut();
    const linked = invoice('10700', '2026-12-20');
    const dropped = invoice('10600', '2026-12-19');
    const early = invoice('10500', '2026-12-18');
    for (const each of [linked, dropped, early]) {
      agreements.holds(invoiceWithTerms(each));
    }
    const unlinked = [
      INVOICE_10800,
      invoice('9900', '2026-12-24'),
      invoice('10801', '2026-12-25'),
    ];
    salesDocuments.leavesUnlinked(...unlinked);
    salesDocuments.holdsInvoices(
      ...unlinked,
      { ...linked, amount: 0n },
      { ...early, date: CalendarDate.fromString('2026-10-22') },
      invoice('10400', '2026-12-17', { amount: 0n }),
    );

    const items = await sut.execute();

    expect(
      items.map((item) => [
        item.reference,
        item.invoice !== null,
        item.status,
        item.flags,
      ]),
    ).toEqual([
      ['inv-10801', true, 'without-terms', []],
      ['inv-10800', true, 'without-terms', []],
      ['inv-9900', true, 'without-terms', []],
      ['inv-10700', true, 'with-terms', ['invoice-mismatch']],
      ['inv-10600', false, 'with-terms', ['invoice-mismatch']],
      ['inv-10500', false, 'with-terms', ['invoice-mismatch']],
    ]);
  });

  it('counts what was paid off what it still owes, and flags the bounced cheque that paid it', async () => {
    const { sut, salesDocuments, agreements, accounts } = makeSut();
    const agreement = invoiceWithTerms();
    agreements.holds(agreement);
    const received = cheque('530', '594227', 8_000_000n);
    salesDocuments.leavesUnlinked(INVOICE_10800);
    accounts.holds(
      accountSettling(
        agreement.obligations()[0],
        5_000_000n,
        ACCOUNT_NOW,
        INVOICE_CUSTOMER.detailCode,
        { document: 'invoice', reference: 'inv-10800' },
        received,
      ),
    );
    salesDocuments.receives(bounced(received));

    const [item] = await sut.execute();

    expect(item).toMatchObject({
      status: 'with-terms',
      stillOwed: 45_000_000n,
      flags: ['bounced-cheque'],
    });
  });

  it('shows an invoice whose terms were removed without terms', async () => {
    const { sut, salesDocuments, agreements } = makeSut();
    agreements.holds(invoiceWithTermsRemoved());
    salesDocuments.leavesUnlinked(INVOICE_10800);

    const [item] = await sut.execute();

    expect([item.status, item.stillOwed]).toEqual(['without-terms', null]);
  });

  it('drops what a leaky source answers from before the start date or with nothing unlinked', async () => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.leavesUnlinked(
      invoice('1', '2026-10-22'),
      invoice('2', '2026-12-24', { amount: 0n }),
    );

    expect(await sut.execute()).toEqual([]);
  });

  it('makes each read of the sales data at most once, asking only for those not already read', async () => {
    const { sut, salesDocuments, agreements } = makeSut();
    agreements.holds(invoiceWithTerms());
    agreements.holds(invoiceWithTerms(invoice('10700', '2026-12-20')));
    agreements.holds(invoiceWithTerms(invoice('10600', '2026-12-19')));
    salesDocuments.leavesUnlinked(INVOICE_10800);

    await sut.execute();

    expect(salesDocuments.unlinkedReads).toBe(1);
    expect(salesDocuments.invoicesAsked).toEqual([['inv-10700', 'inv-10600']]);
    expect(salesDocuments.receiptReads).toBe(0);
  });

  it('lets the sales data being unreadable through', async () => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.becomesUnreachable();

    await expect(sut.execute()).rejects.toBeInstanceOf(SalesDataUnavailable);
  });
});
