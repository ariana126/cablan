import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';

import { ListProformasHandler } from './list-proformas.handler';
import { ListProformasQuery } from './list-proformas.query';

function makeSut(start = '2026-10-23') {
  const salesDocuments = new StubSalesDocuments();
  const startDates = new FixedFinanceStartDates(
    FinanceStartDate.fromString(start),
  );
  const sut = new ListProformasHandler(salesDocuments, startDates);
  return { sut, salesDocuments, startDates };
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

    expect(await sut.execute(new ListProformasQuery())).toEqual([newer, older]);
  });

  it('puts the higher number first among pro-formas of one day', async () => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.answers(
      proforma('1405091409', '2026-12-05'),
      proforma('1405091410', '2026-12-05'),
      proforma('1405091402', '2026-12-05'),
    );

    const listed = await sut.execute(new ListProformasQuery());

    expect(listed.map((each) => each.number)).toEqual([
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

    const listed = await sut.execute(new ListProformasQuery());

    expect(listed.map((each) => each.number)).toEqual(['1405080101']);
  });

  it('asks for the pro-formas since the start date of the moment', async () => {
    const { sut, salesDocuments, startDates } = makeSut('2026-10-23');
    salesDocuments.answers(proforma('1405080501', '2026-10-27'));
    startDates.moveTo(FinanceStartDate.fromString('2026-11-01'));

    expect(await sut.execute(new ListProformasQuery())).toEqual([]);
  });

  it('keeps a pro-forma whose customer is unknown', async () => {
    const { sut, salesDocuments } = makeSut();
    const unknownCustomer = proforma('1405091401', '2026-12-05', {
      customer: null,
    });
    salesDocuments.answers(unknownCustomer);

    expect(await sut.execute(new ListProformasQuery())).toEqual([
      unknownCustomer,
    ]);
  });

  it('fails as unavailable when the sales data cannot be read', async () => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.becomesUnreachable();

    await expect(sut.execute(new ListProformasQuery())).rejects.toBeInstanceOf(
      SalesDataUnavailable,
    );
  });
});
