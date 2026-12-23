import {
  accountSettling,
  accountSpendingCreditOf,
  bounced,
  cheque,
  CUSTOMER_CODE,
  prepaymentOf,
  PROFORMA_SOURCE,
} from '@finance/application/support/account-fixtures';
import { linkedInvoice } from '@finance/application/support/conversion-fixtures';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
} from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { Receipt } from '@finance/domain/value/receipt';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { SettlementTerm } from '@finance/domain/value/settlement-term';
import { SettlementTerms } from '@finance/domain/value/settlement-terms';

import { ListProformasHandler } from './list-proformas.handler';
import { ListProformasQuery } from './list-proformas.query';

function makeSut(start = '2026-10-23') {
  const salesDocuments = new StubSalesDocuments();
  const startDates = new FixedFinanceStartDates(
    FinanceStartDate.fromString(start),
  );
  const statuses = new InMemoryProformaStatusRepository();
  const clock = new FixedClock(new Date('2026-12-20T06:30:00.000Z'));
  const accounts = new InMemoryCustomerAccountRepository();
  const sut = new ListProformasHandler(
    salesDocuments,
    startDates,
    statuses,
    accounts,
    clock,
    statuses,
    accounts,
  );
  return { sut, salesDocuments, startDates, statuses, accounts, clock };
}

async function listed(sut: ListProformasHandler): Promise<ProformaSummary[]> {
  const items = await sut.execute(new ListProformasQuery());
  return items.map((item) => item.proforma);
}

function proforma(
  number: string,
  date: string,
  overrides: Partial<ProformaSummary> = {},
): ProformaSummary {
  return {
    reference: `ref-${number}`,
    number,
    date: CalendarDate.fromString(date),
    validUntil: null,
    customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
    finalAmount: 1000n,
    paymentTerms: { method: null, description: null },
    ...overrides,
  };
}

describe('ListProformasHandler', () => {
  it('lists the pro-formas newest first', async () => {
    const { sut, salesDocuments } = makeSut();
    const older = proforma('1405090801', '2026-11-29', {
      validUntil: CalendarDate.fromString('2026-12-11'),
      customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
      finalAmount: 165_920_000n,
    });
    const newer = proforma('1405091401', '2026-12-05', {
      finalAmount: 168_520_000n,
    });
    salesDocuments.answers(older, newer);

    expect(await listed(sut)).toEqual([newer, older]);
  });

  it('puts the higher number first among pro-formas of one day', async () => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.answers(
      proforma('1405091409', '2026-12-05'),
      proforma('1405091410', '2026-12-05'),
      proforma('1405091402', '2026-12-05'),
    );

    const numbers = await listed(sut);

    expect(numbers.map((each) => each.number)).toEqual([
      '1405091410',
      '1405091409',
      '1405091402',
    ]);
  });

  it('drops a pro-forma dated before the start, even when the sales data hands one over', async () => {
    const { sut, salesDocuments } = makeSut('2026-10-23');
    salesDocuments.answers(
      proforma('1405072001', '2026-10-12'),
      proforma('1405080101', '2026-10-23'),
    );

    const numbers = await listed(sut);

    expect(numbers.map((each) => each.number)).toEqual(['1405080101']);
  });

  it('asks for the pro-formas since the start date of the moment', async () => {
    const { sut, salesDocuments, startDates } = makeSut('2026-10-23');
    salesDocuments.answers(proforma('1405080501', '2026-10-27'));
    startDates.moveTo(FinanceStartDate.fromString('2026-11-01'));

    expect(await listed(sut)).toEqual([]);
  });

  it('keeps a pro-forma whose customer is unknown', async () => {
    const { sut, salesDocuments } = makeSut();
    const unknownCustomer = proforma('1405091401', '2026-12-05', {
      customer: null,
    });
    salesDocuments.answers(unknownCustomer);

    expect(await listed(sut)).toEqual([unknownCustomer]);
  });

  it('fails as unavailable when the sales data cannot be read', async () => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.becomesUnreachable();

    await expect(sut.execute(new ListProformasQuery())).rejects.toBeInstanceOf(
      SalesDataUnavailable,
    );
  });

  it('shows an untouched pro-forma as awaiting, without an approval date', async () => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.answers(
      proforma('1405091401', '2026-12-05', {
        validUntil: CalendarDate.fromString('2027-01-31'),
      }),
    );

    const [item] = await sut.execute(new ListProformasQuery());

    expect(item.status).toBe('awaiting');
    expect(item.approvalDate).toBeNull();
    expect(item.flags).toEqual([]);
  });

  it('matches each pro-forma to its status record by reference', async () => {
    const { sut, salesDocuments, statuses } = makeSut();
    const acted = proforma('1405091401', '2026-12-05');
    salesDocuments.answers(acted, proforma('1405091402', '2026-12-05'));
    const record = ProformaStatus.untouched(acted.reference);
    record.approve('awaiting', CalendarDate.fromString('2026-12-18'), {
      proforma: acted,
      by: { userId: 'user-1', name: 'کریمی' },
      at: new Date('2026-12-20T06:30:00.000Z'),
      settled: SettledObligations.none(),
      invoicesWithDecidedReturns: new Set<string>(),
    });
    await statuses.save(record);

    const items = await sut.execute(new ListProformasQuery());

    expect(
      items.map((item) => [
        item.proforma.number,
        item.status,
        item.approvalDate?.asString() ?? null,
      ]),
    ).toEqual([
      ['1405091402', 'awaiting', null],
      ['1405091401', 'approved', '2026-12-18'],
    ]);
  });

  it('flags each pro-forma as of today in Tehran', async () => {
    const { sut, salesDocuments, clock } = makeSut();
    salesDocuments.answers(
      proforma('1405091401', '2026-12-05', {
        validUntil: CalendarDate.fromString('2026-12-20'),
        customer: null,
      }),
    );
    clock.set(new Date('2026-12-20T20:30:00.000Z')); // 00:00 on the 21st in Tehran

    const [item] = await sut.execute(new ListProformasQuery());

    expect(item.flags).toEqual(['expired', 'no-detail-code']);
  });

  describe('settlement flags (area 2)', () => {
    const BY = { userId: 'user-1', name: 'کریمی' };
    const AT = new Date('2026-12-20T06:30:00.000Z');
    const HALF_NOW = SettlementTerm.of({
      prepayment: true,
      amount: { kind: 'percentage', percent: 50 },
      methods: ['cash'],
      due: { basis: 'after-approval', days: 3 },
    });
    const REST = SettlementTerm.of({
      prepayment: false,
      amount: { kind: 'remainder' },
      methods: ['cheque'],
      due: { basis: 'date', date: CalendarDate.fromString('2027-03-06') },
    });

    async function listedFlags(
      finalAmountNow: bigint,
      terms: SettlementTerm[] | null,
    ): Promise<string[]> {
      const { sut, salesDocuments, statuses } = makeSut();
      const approvedThen = proforma('1405091401', '2026-12-05');
      const record = ProformaStatus.untouched(approvedThen.reference);
      const context = {
        proforma: approvedThen,
        by: BY,
        at: AT,
        settled: SettledObligations.none(),
        invoicesWithDecidedReturns: new Set<string>(),
      };
      if (terms !== null) {
        record.saveTerms(0, SettlementTerms.of(terms), null, context);
      }
      record.approve(
        'awaiting',
        CalendarDate.fromString('2026-12-18'),
        context,
      );
      await statuses.save(record);
      salesDocuments.answers({ ...approvedThen, finalAmount: finalAmountNow });

      const [item] = await sut.execute(new ListProformasQuery());
      return item.flags;
    }

    it('flags an approved pro-forma without terms as incomplete, after area 1’s flags', async () => {
      expect(await listedFlags(1000n, null)).toEqual([
        'no-validity-date',
        'incomplete-terms',
      ]);
    });

    it('flags nothing more while its obligations add up to the final amount now', async () => {
      expect(await listedFlags(1000n, [HALF_NOW, REST])).toEqual([
        'no-validity-date',
      ]);
    });

    it('flags a mismatch once the final amount changed under complete terms', async () => {
      expect(await listedFlags(1200n, [HALF_NOW, REST])).toEqual([
        'no-validity-date',
        'obligations-mismatch',
      ]);
    });
  });

  describe('invoice flags (area 3)', () => {
    it('flags a pro-forma with a linked invoice not converted, whatever its status, reading the invoices once', async () => {
      const { sut, salesDocuments } = makeSut();
      salesDocuments.answers(
        proforma('1405090801', '2026-11-29'),
        proforma('1405091401', '2026-12-05'),
      );
      salesDocuments.links(
        linkedInvoice('10347', 500n, '2026-12-23', 'ref-1405090801'),
      );

      const items = await sut.execute(new ListProformasQuery());

      expect(items.map((item) => item.flags)).toEqual([
        ['no-validity-date'],
        ['no-validity-date', 'invoice-to-convert'],
      ]);
      expect(salesDocuments.invoiceReads).toBe(1);
    });
  });
});

describe('ListProformasHandler with settlements (area 4)', () => {
  it('flags a pro-forma settled from an account other than its customer’s now', async () => {
    const { sut, salesDocuments, statuses, accounts } = makeSut();
    salesDocuments.answers(CONVERSION_PROFORMA, {
      ...CONVERSION_PROFORMA,
      reference: 'ref-2',
      number: '1405090802',
    });
    const record = approvedWithBrdTerms(new Date('2026-12-03T06:30:00.000Z'));
    await statuses.save(record);
    accounts.holds(
      accountSettling(prepaymentOf(record), 1_000_000n, new Date(), '02/5/620'),
    );

    const items = await sut.execute();

    expect(
      items.map((item) => [
        item.proforma.reference,
        item.flags.includes('customer-mismatch'),
      ]),
    ).toEqual([
      ['ref-2', false],
      ['ref-1', true],
    ]);
  });
});

describe('ListProformasHandler with bounced cheques (area 5)', () => {
  const RECEIVED = cheque('530', '594227', 8_000_000n);
  const AT = new Date('2026-12-15T06:30:00.000Z');

  async function settledBy(receipt: Receipt) {
    const { sut, salesDocuments, statuses, accounts } = makeSut();
    salesDocuments.answers(CONVERSION_PROFORMA);
    const record = approvedWithBrdTerms(new Date('2026-12-03T06:30:00.000Z'));
    await statuses.save(record);
    const account = accountSettling(
      prepaymentOf(record),
      5_000_000n,
      AT,
      CUSTOMER_CODE,
      PROFORMA_SOURCE,
      receipt,
    );
    accounts.holds(account);
    return { sut, salesDocuments, accounts, account };
  }

  it('flags a pro-forma settled by a bounced cheque until it is decided on, reading the receipts once', async () => {
    const { sut, salesDocuments, accounts, account } =
      await settledBy(RECEIVED);
    salesDocuments.receives(bounced(RECEIVED));

    const [undecided] = await sut.execute();
    expect(salesDocuments.receiptReads).toBe(1);
    account.awaitCheque(1, RECEIVED.reference, bounced(RECEIVED), 'دلیل', {
      by: { userId: 'u', name: 'یاشار' },
      at: AT,
      customerName: null,
    });
    accounts.holds(account);
    const [awaiting] = await sut.execute();

    expect(undecided.flags).toEqual(['bounced-cheque']);
    expect(awaiting.flags).toEqual(['bounced-cheque-awaiting']);
  });

  it('asks for each allocated receipt once, however many allocations name it', async () => {
    const { sut, salesDocuments, accounts, account } =
      await settledBy(RECEIVED);
    const { obligation } = account.settlements()[0];
    const again = accountSettling(
      prepaymentOf(approvedWithBrdTerms(AT)),
      1_000_000n,
      AT,
      '02/5/620',
      obligation!.source,
      RECEIVED,
    );
    accounts.holds(again);
    const asked = jest.spyOn(salesDocuments, 'receiptsByReferences');

    await sut.execute();

    expect(asked.mock.calls).toEqual([[['chq-530-594227']]]);
  });

  it('reads no receipt when nothing is allocated', async () => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.answers(CONVERSION_PROFORMA);

    await sut.execute();

    expect(salesDocuments.receiptReads).toBe(0);
  });

  it('does not flag a pro-forma paid from credit a bounced cheque brought', async () => {
    const { sut, salesDocuments, statuses, accounts } = makeSut();
    salesDocuments.answers(CONVERSION_PROFORMA);
    salesDocuments.receives(bounced(RECEIVED));
    const record = approvedWithBrdTerms(new Date('2026-12-03T06:30:00.000Z'));
    await statuses.save(record);
    accounts.holds(accountSpendingCreditOf(RECEIVED, prepaymentOf(record), AT));

    const [item] = await sut.execute();

    expect(item.flags).toEqual([]);
  });
});
