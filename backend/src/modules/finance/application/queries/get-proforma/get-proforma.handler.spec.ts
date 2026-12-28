import { ProformaNotFound } from '@finance/application/exceptions';
import {
  accountSettling,
  bounced,
  cheque,
  CUSTOMER_CODE,
  deposit,
  prepaymentOf,
  PROFORMA_SOURCE,
} from '@finance/application/support/account-fixtures';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { DeliverySchedule } from '@finance/domain/value/delivery-schedule';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { NOTHING_FREED } from '@finance/domain/value/proforma-ending';
import { invoiceCountOf } from '@finance/domain/value/proforma-invoice-count';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { SettlementTerm } from '@finance/domain/value/settlement-term';
import { SettlementTerms } from '@finance/domain/value/settlement-terms';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';

import { GetProformaHandler } from './get-proforma.handler';
import { GetProformaQuery } from './get-proforma.query';

const NOW = new Date('2026-12-20T06:30:00.000Z');

const PROFORMA: ProformaSummary = {
  reference: 'ref-1',
  number: '1405091401',
  date: CalendarDate.fromString('2026-12-05'),
  validUntil: null,
  customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
  finalAmount: 168_520_000n,
  paymentTerms: {
    method: '60 درصد پیش پرداخت الباقی نقد در زمان تحویل کالا',
    description: 'تحویل در دو مرحله',
  },
};

function makeSut() {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(PROFORMA);
  const statuses = new InMemoryProformaStatusRepository();
  const accounts = new InMemoryCustomerAccountRepository();
  const sut = new GetProformaHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    statuses,
    accounts,
    new FixedClock(NOW),
    accounts,
    statuses,
    statuses,
    new ImmediateUnitOfWork(),
  );
  return { sut, salesDocuments, statuses, accounts };
}

describe('GetProformaHandler', () => {
  it('shows an untouched pro-forma as awaiting, with no history and approve or void allowed', async () => {
    const { sut } = makeSut();

    expect(await sut.execute(new GetProformaQuery('ref-1'))).toEqual({
      proforma: PROFORMA,
      status: 'awaiting',
      approvalDate: null,
      flags: ['no-validity-date'],
      allowedMoves: ['approve', 'void'],
      history: [],
      historyReturns: new Map(),
      version: 0,
      settlement: null,
      deliveries: [],
      obligations: [],
      invoices: [],
      invoiceCount: 0,
      obligationInvoices: new Map(),
      invoiceNumbers: new Map(),
      obligationSettlements: new Map(),
      endings: {
        void: { blockedBy: null, released: 0n, toCredit: 0n, rows: [] },
        close: null,
      },
      link: null,
      linkedFrom: [],
      canLink: true,
      termsProposal: null,
      proformaNumbers: new Map(),
    });
  });

  it('shows its record: status, approval date, allowed moves and history newest first', async () => {
    const { sut, statuses } = makeSut();
    const record = ProformaStatus.untouched('ref-1');
    const by = { userId: 'user-1', name: 'کریمی' };
    record.approve('awaiting', CalendarDate.fromString('2026-12-18'), {
      proforma: PROFORMA,
      by,
      at: new Date('2026-12-19T06:30:00.000Z'),
      settled: SettledObligations.none(),
      invoicesWithDecidedReturns: new Set<string>(),
    });
    record.close(
      'approved',
      'تسویه شد',
      {
        proforma: PROFORMA,
        by,
        at: NOW,
        settled: SettledObligations.none(),
        invoicesWithDecidedReturns: new Set<string>(),
      },
      NOTHING_FREED,
    );
    await statuses.save(record);

    const detail = await sut.execute(new GetProformaQuery('ref-1'));

    expect(detail.status).toBe('closed');
    expect(detail.approvalDate?.asString()).toBe('2026-12-18');
    expect(detail.allowedMoves).toEqual(['reopen']);
    expect(detail.flags).toEqual(['no-validity-date']);
    expect(detail.history.map((move) => move.move)).toEqual([
      'close',
      'approve',
    ]);
  });

  it('is not found for a reference the sales data does not have', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(new GetProformaQuery('ref-unknown')),
    ).rejects.toBeInstanceOf(ProformaNotFound);
  });

  it('is not found for a pro-forma dated before the start date', async () => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.answers({
      ...PROFORMA,
      date: CalendarDate.fromString('2026-10-01'),
    });

    await expect(
      sut.execute(new GetProformaQuery('ref-1')),
    ).rejects.toBeInstanceOf(ProformaNotFound);
  });

  it('reads the record of the key the sales data answers with, not the one asked for', async () => {
    const { sut, salesDocuments, statuses } = makeSut();
    salesDocuments.resolvesAlias('ref-1 ', 'ref-1');
    const record = ProformaStatus.untouched('ref-1');
    record.voidProforma(
      'awaiting',
      'دلیل',
      {
        proforma: PROFORMA,
        by: { userId: 'user-1', name: 'کریمی' },
        at: NOW,
        settled: SettledObligations.none(),
        invoicesWithDecidedReturns: new Set<string>(),
      },
      NOTHING_FREED,
    );
    await statuses.save(record);

    const detail = await sut.execute(new GetProformaQuery('ref-1 '));

    expect(detail.proforma.reference).toBe('ref-1');
    expect(detail.status).toBe('void');
    expect(detail.history).toHaveLength(1);
  });

  describe('the settlement (area 2)', () => {
    const BY = { userId: 'user-1', name: 'کریمی' };
    const DELIVERY = '2027-01-10';

    // Delivery 1 on 2027-01-10; 30% 3 days after approval and the rest 30
    // days after the invoice of delivery 1; approved on 2026-12-18.
    function approvedWithTerms() {
      const record = ProformaStatus.untouched('ref-1');
      const context = {
        proforma: PROFORMA,
        by: BY,
        at: NOW,
        settled: SettledObligations.none(),
        invoicesWithDecidedReturns: new Set<string>(),
      };
      record.saveDeliveries(
        0,
        DeliverySchedule.of([
          {
            number: 1,
            date: CalendarDate.fromString(DELIVERY),
            note: 'مرحله اول',
          },
        ]),
        null,
        context,
      );
      record.saveTerms(
        1,
        SettlementTerms.of([
          SettlementTerm.of({
            prepayment: true,
            amount: { kind: 'percentage', percent: 30 },
            methods: ['cash'],
            due: { basis: 'after-approval', days: 3 },
          }),
          SettlementTerm.of({
            prepayment: false,
            amount: { kind: 'remainder' },
            methods: ['cheque'],
            due: { basis: 'after-invoice', days: 30, deliveryNumber: 1 },
          }),
        ]),
        null,
        context,
      );
      record.approve(
        'awaiting',
        CalendarDate.fromString('2026-12-18'),
        context,
      );
      return { record, context };
    }

    it('shows the version, the terms resolved against the final amount now, the deliveries and the obligations', async () => {
      const { sut, statuses } = makeSut();
      const { record } = approvedWithTerms();
      await statuses.save(record);

      const detail = await sut.execute(new GetProformaQuery('ref-1'));

      expect(detail.version).toBe(3);
      expect(detail.settlement?.complete).toBe(true);
      expect(
        detail.settlement?.terms.map((term) => [
          term.title,
          term.resolvedAmount,
          term.dueOn?.asString() ?? null,
        ]),
      ).toEqual([
        ['پیش‌پرداخت', 50_556_000n, '2026-12-21'],
        ['قسط 1', 117_964_000n, '2027-02-09'],
      ]);
      expect(detail.deliveries).toEqual([
        {
          number: 1,
          date: CalendarDate.fromString(DELIVERY),
          note: 'مرحله اول',
        },
      ]);
      expect(
        detail.obligations.map((each) => [each.kind, each.amount, each.state]),
      ).toEqual([
        ['firm', 50_556_000n, 'active'],
        ['forecast', 117_964_000n, 'active'],
      ]);
      expect(detail.proforma.paymentTerms).toEqual(PROFORMA.paymentTerms);
    });

    it('lists the active obligations first in term order, then those taken out, the latest taken out first', async () => {
      const { sut, statuses } = makeSut();
      const { record, context } = approvedWithTerms();
      record.saveDeliveries(
        3,
        DeliverySchedule.of([
          {
            number: 1,
            date: CalendarDate.fromString('2027-01-20'),
            note: null,
          },
        ]),
        'عقب افتاد',
        context,
      );
      record.stepBack('approved', 'اشتباه', context);
      record.approve(
        'awaiting',
        CalendarDate.fromString('2026-12-19'),
        context,
      );
      await statuses.save(record);

      const detail = await sut.execute(new GetProformaQuery('ref-1'));

      expect(
        detail.obligations.map((each) => [
          each.kind,
          each.dueDate.asString(),
          each.outReason,
        ]),
      ).toEqual([
        ['firm', '2026-12-22', null],
        ['forecast', '2027-02-19', null],
        ['firm', '2026-12-21', 'stepped-back'],
        ['forecast', '2027-02-19', 'stepped-back'],
        ['forecast', '2027-02-09', 'delivery-date-changed'],
      ]);
    });

    it('flags an approved pro-forma without terms as incomplete', async () => {
      const { sut, statuses } = makeSut();
      const record = ProformaStatus.untouched('ref-1');
      record.approve('awaiting', CalendarDate.fromString('2026-12-18'), {
        proforma: PROFORMA,
        by: BY,
        at: NOW,
        settled: SettledObligations.none(),
        invoicesWithDecidedReturns: new Set<string>(),
      });
      await statuses.save(record);

      const detail = await sut.execute(new GetProformaQuery('ref-1'));

      expect(detail.flags).toEqual(['no-validity-date', 'incomplete-terms']);
    });
  });

  describe('the invoices (area 3)', () => {
    const CONVERTED = linkedInvoice('10347', 20_000_000n);

    async function withConversion() {
      const salesDocuments = new StubSalesDocuments();
      salesDocuments.answers(CONVERSION_PROFORMA);
      const statuses = new InMemoryProformaStatusRepository();
      const record = approvedWithBrdTerms(NOW);
      const proposal = record.proposeConversion(CONVERTED, CONVERSION_PROFORMA);
      record.convertInvoice(
        3,
        CONVERTED,
        20_000_000n,
        {
          firm: proposal.firm,
          shrinks: proposal.shrinks.map((row) => ({
            obligationId: row.obligationId,
            shrink: row.shrink,
            remainderDueDate: row.remainderDueDate,
          })),
        },
        null,
        {
          proforma: CONVERSION_PROFORMA,
          by: { userId: 'u', name: 'یاشار' },
          at: NOW,
          settled: SettledObligations.none(),
          invoicesWithDecidedReturns: new Set<string>(),
        },
      );
      await statuses.save(record);
      const sut = new GetProformaHandler(
        salesDocuments,
        new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
        statuses,
        new InMemoryCustomerAccountRepository(),
        new FixedClock(NOW),
        new InMemoryCustomerAccountRepository(),
        statuses,
        statuses,
        new ImmediateUnitOfWork(),
      );
      return { sut, salesDocuments, statuses };
    }

    it('lists every linked invoice by date then number, what may be done with it, and the invoice flags', async () => {
      const { sut, salesDocuments } = await withConversion();
      salesDocuments.links(
        linkedInvoice('10412', 48_000_000n, '2026-12-29'),
        CONVERTED,
        linkedInvoice('10400', 0n, '2026-12-29'),
      );

      const detail = await sut.execute(new GetProformaQuery('ref-1'));

      expect(
        detail.invoices.map((each) => [
          each.number,
          each.date?.asString(),
          each.amountForProforma,
          each.linked,
          each.status,
          each.canConvert,
          each.canUndo,
        ]),
      ).toEqual([
        ['10347', '2026-12-23', 20_000_000n, true, 'converted', false, true],
        ['10400', '2026-12-29', 0n, true, 'not-converted', false, false],
        [
          '10412',
          '2026-12-29',
          48_000_000n,
          true,
          'not-converted',
          true,
          false,
        ],
      ]);
      // CONVERSION_PROFORMA has a validity date and is approved: no area 1 flag.
      expect(detail.flags).toEqual(['invoice-to-convert']);
    });

    it('keeps a converted invoice the sales data no longer links, last, with nothing of it known', async () => {
      const { sut, salesDocuments } = await withConversion();
      salesDocuments.links(linkedInvoice('10412', 48_000_000n, '2026-12-29'));

      const detail = await sut.execute(new GetProformaQuery('ref-1'));

      expect(detail.invoices.at(-1)).toEqual({
        reference: 'inv-10347',
        number: null,
        date: null,
        amountForProforma: null,
        totalAmount: null,
        linked: false,
        status: 'converted',
        canConvert: false,
        canUndo: true,
        returns: [],
      });
      expect(detail.flags).toEqual(['invoice-to-convert', 'invoice-mismatch']);
    });

    it('counts the invoices it lists, an unlinked conversion’s included, as the list does', async () => {
      const { sut, salesDocuments, statuses } = await withConversion();
      const stillLinked = linkedInvoice('10412', 48_000_000n, '2026-12-29');
      salesDocuments.links(stillLinked);

      const detail = await sut.execute(new GetProformaQuery('ref-1'));

      const record = await statuses.find('ref-1');
      expect(detail.invoices).toHaveLength(2);
      expect(detail.invoiceCount).toBe(2);
      expect(detail.invoiceCount).toBe(
        invoiceCountOf([stillLinked], record!.activeConversions()),
      );
    });

    it('names the invoice behind each firm obligation and each forecast it shrank, and the history entry', async () => {
      const { sut, salesDocuments } = await withConversion();
      salesDocuments.links(CONVERTED);

      const detail = await sut.execute(new GetProformaQuery('ref-1'));

      expect(
        detail.obligations.map((each) => [
          each.kind,
          each.state,
          detail.obligationInvoices.get(each.id.asString()) ?? null,
        ]),
      ).toEqual([
        ['firm', 'active', null],
        ['firm', 'active', { invoice: 'inv-10347', outInvoice: null }],
        ['firm', 'active', { invoice: 'inv-10347', outInvoice: null }],
        ['forecast', 'active', null],
        ['forecast', 'active', null],
        ['forecast', 'out', { invoice: null, outInvoice: 'inv-10347' }],
        ['forecast', 'out', { invoice: null, outInvoice: 'inv-10347' }],
      ]);
      expect(detail.invoiceNumbers.get('inv-10347')).toBe('10347');
      expect(detail.history[0].invoiceReference).toBe('inv-10347');
    });
  });
});

async function settledSut(
  accountCode = CUSTOMER_CODE,
  receipt = deposit('520', 13_000_000n),
) {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(CONVERSION_PROFORMA);
  const statuses = new InMemoryProformaStatusRepository();
  const record = approvedWithBrdTerms(NOW);
  await statuses.save(record);
  const prepayment = prepaymentOf(record);
  const accounts = new InMemoryCustomerAccountRepository().holds(
    accountSettling(
      prepayment,
      13_000_000n,
      NOW,
      accountCode,
      PROFORMA_SOURCE,
      receipt,
    ),
  );
  const sut = new GetProformaHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    statuses,
    accounts,
    new FixedClock(NOW),
    accounts,
    statuses,
    statuses,
    new ImmediateUnitOfWork(),
  );
  return { sut, salesDocuments, prepayment, record };
}

describe('GetProformaHandler with settlements (area 4)', () => {
  it('reads what is settled and still owed of each firm obligation, with what settles it', async () => {
    const { sut, salesDocuments, prepayment } = await settledSut();
    salesDocuments.receives(deposit('520', 30_000_000n));

    const detail = await sut.execute(new GetProformaQuery('ref-1'));

    const settlement = detail.obligationSettlements.get(
      prepayment.id.asString(),
    );
    expect(settlement?.settled).toBe(13_000_000n);
    expect(settlement?.stillOwed).toBe(17_000_000n);
    expect(
      settlement?.settlements.map((each) => ({ ...each, id: undefined })),
    ).toEqual([
      {
        id: undefined,
        kind: 'allocation',
        amount: 13_000_000n,
        accountDetailCode: CUSTOMER_CODE,
        receipt: {
          reference: 'rcp-520-1',
          label: 'دریافت سند 520',
          description: 'واریز به ملی 6007',
          inNosa: true,
        },
        returnNumber: null,
      },
    ]);
  });

  it('reads a firm obligation nothing settles as all owed, and leaves forecasts out', async () => {
    const { sut, record } = await settledSut();
    const forecasts = record
      .obligations()
      .filter((each) => each.kind === 'forecast');

    const detail = await sut.execute(new GetProformaQuery('ref-1'));

    expect(forecasts.length).toBeGreaterThan(0);
    for (const forecast of forecasts) {
      expect(detail.obligationSettlements.has(forecast.id.asString())).toBe(
        false,
      );
    }
  });

  it('names a receipt the sales data no longer holds by its reference', async () => {
    const { sut, prepayment } = await settledSut();

    const detail = await sut.execute(new GetProformaQuery('ref-1'));

    expect(
      detail.obligationSettlements.get(prepayment.id.asString())?.settlements[0]
        .receipt,
    ).toEqual({
      reference: 'rcp-520-1',
      label: 'دریافت rcp-520-1',
      description: null,
      inNosa: false,
    });
  });

  it('offers the void and the close, never the step back, while an obligation is settled', async () => {
    const { sut } = await settledSut();

    const detail = await sut.execute(new GetProformaQuery('ref-1'));

    expect(detail.allowedMoves).toEqual(['void', 'close']);
  });

  it('flags a customer mismatch when the settlements come from another account than its customer’s now', async () => {
    const { sut: matching } = await settledSut();
    const { sut: mismatched } = await settledSut('02/5/620');

    const same = await matching.execute(new GetProformaQuery('ref-1'));
    const other = await mismatched.execute(new GetProformaQuery('ref-1'));

    expect(same.flags).not.toContain('customer-mismatch');
    expect(other.flags).toContain('customer-mismatch');
  });

  it('flags a bounced cheque among what settles it (area 5), last', async () => {
    const received = cheque('530', '594227', 13_000_000n);
    const { sut, salesDocuments } = await settledSut('02/5/620', received);
    salesDocuments.receives(bounced(received));

    const detail = await sut.execute(new GetProformaQuery('ref-1'));

    expect(detail.flags).toEqual(['customer-mismatch', 'bounced-cheque']);
  });
});
