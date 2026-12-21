import { ProformaNotFound } from '@finance/application/exceptions';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { DeliverySchedule } from '@finance/domain/value/delivery-schedule';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { SettlementTerm } from '@finance/domain/value/settlement-term';
import { SettlementTerms } from '@finance/domain/value/settlement-terms';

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
  const sut = new GetProformaHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    statuses,
    new FixedClock(NOW),
  );
  return { sut, salesDocuments, statuses };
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
      version: 0,
      settlement: null,
      deliveries: [],
      obligations: [],
      invoices: [],
      obligationInvoices: new Map(),
      invoiceNumbers: new Map(),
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
    });
    record.close('approved', 'تسویه شد', { proforma: PROFORMA, by, at: NOW });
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
    record.voidProforma('awaiting', 'دلیل', {
      proforma: PROFORMA,
      by: { userId: 'user-1', name: 'کریمی' },
      at: NOW,
    });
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
      const context = { proforma: PROFORMA, by: BY, at: NOW };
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
        },
      );
      await statuses.save(record);
      const sut = new GetProformaHandler(
        salesDocuments,
        new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
        statuses,
        new FixedClock(NOW),
      );
      return { sut, salesDocuments };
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
      });
      expect(detail.flags).toEqual(['invoice-to-convert', 'invoice-mismatch']);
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
