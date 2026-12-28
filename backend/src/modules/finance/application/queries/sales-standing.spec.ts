import {
  accountSettling,
  allocatedToSales,
  bounced,
  cheque,
  CUSTOMER_CODE,
  CUSTOMER_NAME,
  deposit,
  owingFromBefore,
  prepaymentOf,
} from '@finance/application/support/account-fixtures';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryInvoiceAgreementRepository } from '@finance/application/support/in-memory-invoice-agreement-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import {
  INVOICE_10800,
  INVOICE_CUSTOMER,
  invoiceWithTerms,
} from '@finance/application/support/invoice-fixtures';
import {
  convertedProforma,
  decide,
  decidingAll,
  INVOICE_10347,
  RETURN_7790,
  RETURN_7811,
} from '@finance/application/support/return-fixtures';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';

import { ListInvoicesHandler } from './list-invoices/list-invoices.handler';
import { ListProformasHandler } from './list-proformas/list-proformas.handler';
import { readSalesStanding } from './sales-standing';

const day = (iso: string) => CalendarDate.fromString(iso);
const AT = new Date('2026-12-03T06:30:00.000Z');
const CUSTOMER = { detailCode: CUSTOMER_CODE, name: CUSTOMER_NAME };

/** The BRD's pro-forma approved, its invoice 10347 converted, today 1405/10/10. */
async function makeSut(record: ProformaStatus | null = convertedProforma(AT)) {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(CONVERSION_PROFORMA);
  salesDocuments.links(INVOICE_10347);
  const startDates = new FixedFinanceStartDates(
    FinanceStartDate.fromString('2026-10-23'),
  );
  const statuses = new InMemoryProformaStatusRepository();
  if (record !== null) await statuses.save(record);
  const accounts = new InMemoryCustomerAccountRepository();
  const agreements = new InMemoryInvoiceAgreementRepository();
  const clock = new FixedClock(new Date('2026-12-31T06:30:00.000Z'));
  return {
    salesDocuments,
    accounts,
    agreements,
    read: () =>
      readSalesStanding({
        salesDocuments,
        startDates,
        statuses,
        obligations: statuses,
        accounts,
        agreements,
        clock,
      }),
    listProformas: () =>
      new ListProformasHandler(
        salesDocuments,
        startDates,
        statuses,
        accounts,
        clock,
        statuses,
        accounts,
      ).execute(),
    listInvoices: () =>
      new ListInvoicesHandler(
        salesDocuments,
        startDates,
        agreements,
        accounts,
        statuses,
        accounts,
      ).execute(),
  };
}

const other = (overrides: Partial<ProformaSummary>): ProformaSummary => ({
  ...CONVERSION_PROFORMA,
  reference: 'ref-2',
  number: '1405090802',
  ...overrides,
});

describe('readSalesStanding', () => {
  describe('pro-formas', () => {
    it('gives each the flags the pro-forma list shows', async () => {
      const record = convertedProforma(AT);
      const { salesDocuments, accounts, read, listProformas } =
        await makeSut(record);
      const received = cheque('530', '594227', 30_000_000n, {
        customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
      });
      salesDocuments.answers(
        { ...CONVERSION_PROFORMA, finalAmount: 110_000_000n },
        other({ validUntil: day('2026-12-30') }),
        other({ reference: 'ref-3', validUntil: day('2027-01-02') }),
        other({ reference: 'ref-4', validUntil: null, customer: null }),
      );
      salesDocuments.links(
        { ...INVOICE_10347, amountForProforma: 21_000_000n },
        linkedInvoice('10350', 5_000_000n),
      );
      salesDocuments.receives(bounced(received));
      salesDocuments.holdsReturns(RETURN_7811);
      await accounts.save(
        accountSettling(
          prepaymentOf(record),
          30_000_000n,
          AT,
          '02/1/001',
          undefined,
          received,
        ),
      );

      const standing = await read();

      const flags = new Map(
        standing.proformas.map((each) => [each.reference, each.flags]),
      );
      expect(flags).toEqual(
        new Map([
          [
            'ref-1',
            [
              'obligations-mismatch',
              'invoice-to-convert',
              'invoice-mismatch',
              'customer-mismatch',
              'bounced-cheque',
              'undecided-return',
            ],
          ],
          ['ref-2', ['expired']],
          ['ref-3', ['expires-soon']],
          ['ref-4', ['no-validity-date', 'no-detail-code']],
        ]),
      );
      const listed = await listProformas();
      expect(
        new Map(listed.map((item) => [item.proforma.reference, item.flags])),
      ).toEqual(flags);
    });

    it('still flags the bounced cheque that paid it once Nosa moves the cheque to another customer, where it is pending', async () => {
      const record = convertedProforma(AT);
      const { salesDocuments, accounts, read } = await makeSut(record);
      const received = cheque('530', '594227', 30_000_000n);
      salesDocuments.receives({
        ...bounced(received),
        customer: INVOICE_CUSTOMER,
      });
      await accounts.save(
        accountSettling(
          prepaymentOf(record),
          30_000_000n,
          AT,
          CUSTOMER_CODE,
          undefined,
          received,
        ),
      );

      const { proformas, receipts } = await read();

      expect(proformas[0].flags).toContain('bounced-cheque');
      expect(receipts).toEqual([
        {
          reference: received.reference,
          receipt: null,
          customer: CUSTOMER,
          used: 30_000_000n,
          unallocated: 0n,
          bouncedFlag: null,
        },
      ]);
    });

    it('gives its status and validity date, awaiting without a record', async () => {
      const { salesDocuments, read } = await makeSut();
      salesDocuments.answers(CONVERSION_PROFORMA, other({ validUntil: null }));

      const { proformas } = await read();

      expect(
        proformas.map(({ reference, status, validUntil }) => [
          reference,
          status,
          validUntil?.asString() ?? null,
        ]),
      ).toEqual([
        ['ref-1', 'approved', '2026-12-11'],
        ['ref-2', 'awaiting', null],
      ]);
    });

    it('lists the invoices left to convert: not those converted, nor those of 0', async () => {
      const { salesDocuments, read } = await makeSut();
      const toConvert = linkedInvoice('10350', 5_000_000n);
      salesDocuments.links(
        INVOICE_10347,
        toConvert,
        linkedInvoice('10351', 0n),
        linkedInvoice('10352', 9_000_000n, '2026-12-23', 'ref-2'),
      );

      const { proformas } = await read();

      expect(proformas.map((each) => each.toConvert)).toEqual([[toConvert]]);
    });

    it('keeps one no longer held, without number, flags or invoices to convert', async () => {
      const { salesDocuments, read } = await makeSut();
      salesDocuments.answers();
      salesDocuments.links(linkedInvoice('10350', 5_000_000n));

      const { proformas } = await read();

      expect(proformas).toMatchObject([
        {
          reference: 'ref-1',
          number: null,
          status: 'approved',
          flags: [],
          toConvert: [],
        },
      ]);
    });
  });

  it('gives each invoice with terms the flags the invoice list shows', async () => {
    const { salesDocuments, agreements, read, listInvoices } = await makeSut();
    await agreements.save(invoiceWithTerms());
    salesDocuments.leavesUnlinked({
      ...INVOICE_10800,
      customer: null,
      amount: 60_000_000n,
    });
    salesDocuments.holdsReturns(RETURN_7790);

    const { invoices, invoicesWithoutTerms } = await read();

    expect(invoices.map((each) => each.flags)).toEqual([
      ['invoice-mismatch', 'no-detail-code', 'undecided-return'],
    ]);
    const listed = await listInvoices();
    expect(listed.map((item) => item.flags)).toEqual(
      invoices.map((each) => each.flags),
    );
    expect(invoicesWithoutTerms).toEqual([]);
  });

  describe('returns', () => {
    it('lists an undecided one once, though its pro-forma is flagged for it too', async () => {
      const { salesDocuments, read } = await makeSut();
      salesDocuments.holdsReturns(RETURN_7811);

      const { returns } = await read();

      expect(returns).toEqual([
        {
          status: 'undecided',
          number: '7811',
          reference: 'ret-7811',
          date: day('2026-12-30'),
          amount: 20_000_000n,
          customer: CUSTOMER,
          invoice: { reference: 'inv-10347', number: '10347' },
        },
      ]);
    });

    it('lists none that is decided and still holds', async () => {
      const record = convertedProforma(AT);
      const { salesDocuments, accounts, read } = await makeSut(record);
      salesDocuments.holdsReturns(RETURN_7811);
      const account = CustomerAccount.opened(CUSTOMER_CODE);
      decide(account, RETURN_7811, record, decidingAll(record), AT);
      await accounts.save(account);

      const { returns } = await read();

      expect(returns).toEqual([]);
    });

    it('gives a mismatched one its own amount now', async () => {
      const record = convertedProforma(AT);
      const { salesDocuments, accounts, read } = await makeSut(record);
      salesDocuments.holdsReturns({ ...RETURN_7811, amount: 18_000_000n });
      const account = CustomerAccount.opened(CUSTOMER_CODE);
      decide(account, RETURN_7811, record, decidingAll(record), AT);
      await accounts.save(account);

      const { returns } = await read();

      expect(returns).toMatchObject([
        { status: 'mismatched', number: '7811', amount: 18_000_000n },
      ]);
    });

    it('gives one no longer held what its decision applied', async () => {
      const record = convertedProforma(AT);
      const { accounts, read } = await makeSut(record);
      const account = CustomerAccount.opened(CUSTOMER_CODE);
      decide(account, RETURN_7811, record, decidingAll(record), AT);
      await accounts.save(account);

      const { returns } = await read();

      expect(returns).toEqual([
        {
          status: 'mismatched',
          number: null,
          reference: 'ret-7811',
          date: null,
          amount: 20_000_000n,
          customer: CUSTOMER,
          invoice: { reference: 'inv-10347', number: '10347' },
        },
      ]);
    });

    it('lists one of an invoice not found, or from before the start, apart', async () => {
      const { salesDocuments, read } = await makeSut();
      const nobody = { detailCode: '02/9/900', name: 'سیم‌ساز' };
      salesDocuments.holdsReturns({
        ...RETURN_7811,
        customer: nobody,
        invoice: null,
        proforma: null,
      });

      const { returns } = await read();

      expect(returns).toMatchObject([
        { status: 'before-start', customer: nobody, invoice: null },
      ]);
    });
  });

  it('names a customer as a pending receipt does, though it counts nothing of it', async () => {
    const { salesDocuments, accounts, read } = await makeSut();
    const nobody = { detailCode: '02/9/900', name: 'سیم‌ساز' };
    salesDocuments.receives(deposit('520', 30_000_000n, { customer: nobody }));
    const account = CustomerAccount.opened(nobody.detailCode);
    account.setOpeningCredit(0, 1000n, 'مانده', {
      by: { userId: 'u', name: 'یاشار' },
      at: AT,
      customerName: null,
    });
    await accounts.save(account);

    const { receipts, credits } = await read();

    expect(receipts).toEqual([]);
    expect(credits).toEqual([{ customer: nobody, balance: 1000n }]);
  });

  it('reads each source once, whoever the customers are', async () => {
    const record = approvedWithBrdTerms(AT);
    const { salesDocuments, accounts, agreements, read } =
      await makeSut(record);
    salesDocuments.answers(
      CONVERSION_PROFORMA,
      other({ customer: INVOICE_CUSTOMER }),
    );
    salesDocuments.leavesUnlinked(INVOICE_10800);
    salesDocuments.receives(
      deposit('520', 30_000_000n),
      deposit('521', 5_000_000n, { customer: INVOICE_CUSTOMER }),
    );
    salesDocuments.holdsReturns(RETURN_7811, RETURN_7790);
    await agreements.save(invoiceWithTerms());
    await accounts.save(accountSettling(prepaymentOf(record), 30_000_000n, AT));

    await read();

    expect(salesDocuments).toMatchObject({
      proformaReads: 1,
      invoiceReads: 1,
      receiptReads: 1,
      returnReads: 1,
      unlinkedReads: 1,
      invoicesAsked: [],
    });
  });

  it('reads each account’s active opening obligations, with what they still owe', async () => {
    const { salesDocuments, accounts, read } = await makeSut();
    salesDocuments.receives(deposit('520', 30_000_000n));
    const account = owingFromBefore(
      allocatedToSales(CustomerAccount.opened(CUSTOMER_CODE), 'rcp-520-1'),
      { amount: 4_000_000n, dueDate: '2027-01-05' },
      { amount: 6_000_000n, dueDate: '2027-02-05' },
    );
    const [first, second] = account.openingObligations();
    const context = {
      by: { userId: 'u', name: 'یاشار' },
      at: AT,
      customerName: null,
    };
    account.allocate(
      2,
      'rcp-520-1',
      deposit('520', 30_000_000n),
      [
        {
          amount: 1_500_000n,
          target: {
            found: 'obligation',
            obligation: account.openingTarget(first.id)!,
          },
        },
      ],
      context,
    );
    account.undoOpeningObligation(3, second.id, 'اشتباه', context);
    await accounts.save(account);

    const { openings } = await read();

    expect(openings).toEqual([
      {
        customer: CUSTOMER,
        obligations: [
          {
            title: 'تعهد اولیه',
            kind: 'firm',
            dueDate: day('2027-01-05'),
            stillOwed: 2_500_000n,
            heldByReturn: null,
          },
        ],
      },
    ]);
  });
});
