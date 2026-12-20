import { ProformaNotFound } from '@finance/application/exceptions';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';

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
});
