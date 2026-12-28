import {
  accountSettling,
  allocatedToSales,
  bounced,
  cheque,
  CUSTOMER_CODE,
  deposit,
  prepaymentOf,
} from '@finance/application/support/account-fixtures';
import {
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
  invoiceWithTerms,
} from '@finance/application/support/invoice-fixtures';
import {
  convertedProforma,
  INVOICE_10347,
  RETURN_7811,
} from '@finance/application/support/return-fixtures';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';

import { GetSalesPlanHandler } from '../get-sales-plan/get-sales-plan.handler';
import { GetSalesPlanQuery } from '../get-sales-plan/get-sales-plan.query';
import { ListFollowUpsHandler } from './list-follow-ups.handler';

const AT = new Date('2026-12-03T06:30:00.000Z');

/** The BRD's pro-forma, its invoice 10347 converted; today 1405/10/10. */
async function makeSut() {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(CONVERSION_PROFORMA);
  salesDocuments.links(INVOICE_10347);
  const startDates = new FixedFinanceStartDates(
    FinanceStartDate.fromString('2026-10-23'),
  );
  const statuses = new InMemoryProformaStatusRepository();
  const record = convertedProforma(AT);
  await statuses.save(record);
  const accounts = new InMemoryCustomerAccountRepository();
  const agreements = new InMemoryInvoiceAgreementRepository();
  const clock = new FixedClock(new Date('2026-12-31T06:30:00.000Z'));
  const sources = [
    salesDocuments,
    startDates,
    statuses,
    statuses,
    accounts,
    agreements,
    clock,
  ] as const;
  return {
    sut: new ListFollowUpsHandler(...sources),
    salesPlan: new GetSalesPlanHandler(...sources),
    salesDocuments,
    accounts,
    agreements,
    record,
  };
}

/** What the plan's decision and the follow-up on it share. */
const linksOf = (each: {
  kind: string;
  amount: bigint;
  proformaReference: string | null;
  invoiceReference: string | null;
}) => [each.kind, each.amount, each.proformaReference, each.invoiceReference];

describe('ListFollowUpsHandler', () => {
  it("holds each of the sales plan's decisions as the plan has it, returns by their own amount", async () => {
    const { sut, salesPlan, salesDocuments, accounts, agreements, record } =
      await makeSut();
    const received = cheque('530', '594227', 8_000_000n);
    agreements.holds(invoiceWithTerms());
    salesDocuments.leavesUnlinked({ ...INVOICE_10800, amount: 60_000_000n });
    salesDocuments.receives(
      bounced(received),
      deposit('540', 4_000_000n, { kind: 'cheque', chequeMismatch: true }),
    );
    salesDocuments.holdsReturns(RETURN_7811);
    accounts.holds(
      allocatedToSales(
        accountSettling(
          prepaymentOf(record),
          8_000_000n,
          AT,
          CUSTOMER_CODE,
          undefined,
          received,
        ),
        'rcp-540-1',
      ),
    );

    const items = await sut.execute();

    const { decisions } = await salesPlan.execute(
      new GetSalesPlanQuery('month', null, null, null),
    );
    expect(items.map((item) => linksOf(item))).toEqual([
      ['bounced-cheque', 8_000_000n, null, null],
      ['overdue-firm', 22_000_000n, 'ref-1', null],
      ['sales-invoice-mismatch', 50_000_000n, null, 'inv-10800'],
      ['cheque-mismatch', 4_000_000n, null, null],
      ['undecided-return', 20_000_000n, null, null],
    ]);
    const shared = decisions.filter(({ kind }) => kind !== 'undecided-return');
    expect(shared).toHaveLength(4);
    expect(items.map((item) => linksOf(item))).toEqual(
      expect.arrayContaining(shared.map((decision) => linksOf(decision))),
    );
    expect(
      decisions.find(({ kind }) => kind === 'undecided-return')?.amount,
    ).toBe(14_000_000n);
  });

  it('adds what the plan has no word for', async () => {
    const { sut, salesDocuments, accounts } = await makeSut();
    salesDocuments.links(INVOICE_10347, linkedInvoice('10350', 5_000_000n));
    salesDocuments.leavesUnlinked(INVOICE_10800);
    salesDocuments.receives(deposit('520', 20_000_000n));
    accounts.holds(
      allocatedToSales(CustomerAccount.opened(CUSTOMER_CODE), 'rcp-520-1'),
    );

    const items = await sut.execute();

    expect(items.map(({ kind, amount }) => [kind, amount])).toEqual([
      ['overdue-firm', 30_000_000n],
      ['invoice-to-convert', 5_000_000n],
      ['invoice-without-terms', 50_000_000n],
      ['unallocated-receipt', 20_000_000n],
    ]);
  });

  it('asks nothing about a pending receipt, one unlike its cheques included', async () => {
    const { sut, salesDocuments } = await makeSut();
    salesDocuments.receives(
      deposit('520', 20_000_000n),
      cheque('530', '594227', 8_000_000n),
      deposit('540', 4_000_000n, { kind: 'cheque', chequeMismatch: true }),
    );

    const items = await sut.execute();

    expect(items.map(({ kind }) => kind)).toEqual(['overdue-firm']);
  });

  it('fails when the sales data cannot be read', async () => {
    const { sut, salesDocuments } = await makeSut();
    salesDocuments.becomesUnreachable();

    await expect(sut.execute()).rejects.toBeInstanceOf(SalesDataUnavailable);
  });
});
