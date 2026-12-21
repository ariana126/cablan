import { ProformaNotFound } from '@finance/application/exceptions';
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
});
