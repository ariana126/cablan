import { ProformaNotFound } from '@finance/application/exceptions';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { ProformaLine } from '@finance/domain/value/proforma-line';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';

import { GetProformaLinesHandler } from './get-proforma-lines.handler';
import { GetProformaLinesQuery } from './get-proforma-lines.query';

const PROFORMA: ProformaSummary = {
  reference: 'ref-1',
  number: '1405090801',
  date: CalendarDate.fromString('2026-11-29'),
  validUntil: null,
  customer: null,
  finalAmount: 165_920_000n,
  paymentTerms: { method: null, description: null },
};

const CABLE: ProformaLine = {
  kind: 'goods',
  goods: { code: '101', name: 'کابل' },
  title: 'کابل',
  quantity: '1000',
  unit: 'متر',
  unitPrice: 90_000n,
  discount: 0n,
  tax: 0n,
  fare: 0n,
  amount: 90_000_000n,
};

const WIRE: ProformaLine = {
  ...CABLE,
  goods: { code: '102', name: 'سیم' },
  title: 'سیم',
  unitPrice: 75_920n,
  amount: 75_920_000n,
};

function makeSut() {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(PROFORMA);
  const startDates = new FixedFinanceStartDates(
    FinanceStartDate.fromString('2026-10-23'),
  );
  const sut = new GetProformaLinesHandler(salesDocuments, startDates);
  return { sut, salesDocuments, startDates };
}

describe('GetProformaLinesHandler', () => {
  it('answers the lines in the sales data’s order, with their sum', async () => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.holdsLines(WIRE, CABLE);

    const answered = await sut.execute(new GetProformaLinesQuery('ref-1'));

    expect(answered).toEqual({ items: [WIRE, CABLE], total: 165_920_000n });
  });

  it('answers no lines and a total of nothing for a pro-forma without lines', async () => {
    const { sut } = makeSut();

    const answered = await sut.execute(new GetProformaLinesQuery('ref-1'));

    expect(answered).toEqual({ items: [], total: 0n });
  });

  it('does not find a pro-forma the sales data has not', async () => {
    const { sut } = makeSut();

    const answered = sut.execute(new GetProformaLinesQuery('ref-99'));

    await expect(answered).rejects.toThrow(ProformaNotFound);
  });

  it('asks from the start date of the moment, each time', async () => {
    const { sut, salesDocuments, startDates } = makeSut();
    await sut.execute(new GetProformaLinesQuery('ref-1'));
    startDates.moveTo(FinanceStartDate.fromString('2026-11-01'));

    await sut.execute(new GetProformaLinesQuery('ref-1'));

    expect(salesDocuments.linesAskedFrom).toEqual(['2026-10-23', '2026-11-01']);
  });

  it('passes on that the sales data cannot be read', async () => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.becomesUnreachable();

    const answered = sut.execute(new GetProformaLinesQuery('ref-1'));

    await expect(answered).rejects.toThrow(SalesDataUnavailable);
  });
});
