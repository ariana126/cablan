import { ProformaNotFound } from '@finance/application/exceptions';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import { StubDisplayNameProvider } from '@finance/application/support/stub-display-name-provider';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { ProformaDeliveriesRegistered } from '@finance/domain/events/proforma-deliveries-registered.event';
import { DeliveryDateBeforeProforma } from '@finance/domain/exceptions/delivery-date-before-proforma.exception';
import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { Delivery } from '@finance/domain/value/delivery-schedule';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { Identity } from '@framework/domain';

import { SaveDeliveriesCommand } from './save-deliveries.command';
import { SaveDeliveriesHandler } from './save-deliveries.handler';

const NOW = new Date('2026-12-07T06:30:00.000Z');
const KARIMI = Identity.fromString('00000000-0000-4000-8000-000000000008');

const PROFORMA: ProformaSummary = {
  reference: 'ref-1',
  number: '1405090801',
  date: CalendarDate.fromString('2026-11-29'),
  validUntil: CalendarDate.fromString('2026-12-11'),
  customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
  finalAmount: 165_920_000n,
  paymentTerms: { method: null, description: null },
};

function makeSut() {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(PROFORMA);
  const statuses = new InMemoryProformaStatusRepository();
  const accounts = new InMemoryCustomerAccountRepository();
  const unitOfWork = new ImmediateUnitOfWork();
  const sut = new SaveDeliveriesHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    statuses,
    accounts,
    new StubDisplayNameProvider().name(KARIMI, 'کریمی'),
    new FixedClock(NOW),
    unitOfWork,
  );
  return { sut, accounts, unitOfWork, statuses };
}

function delivery(number: number, date: string | null): Delivery {
  return {
    number,
    date: date === null ? null : CalendarDate.fromString(date),
    note: null,
  };
}

function save(
  expectedVersion: number,
  deliveries: Delivery[],
  reference = 'ref-1',
): SaveDeliveriesCommand {
  return new SaveDeliveriesCommand(
    reference,
    expectedVersion,
    null,
    deliveries,
    KARIMI,
  );
}

describe('SaveDeliveriesHandler', () => {
  it('saves the schedule of an untouched pro-forma, by the actor as named now', async () => {
    const { sut, statuses } = makeSut();

    await sut.execute(save(0, [delivery(2, null), delivery(1, '2026-12-26')]));

    const saved = await statuses.find('ref-1');
    expect(
      saved
        ?.deliveries()
        .list()
        .map((each) => each.number),
    ).toEqual([1, 2]);
    expect(saved?.moves()).toEqual([
      expect.objectContaining({
        move: 'register-deliveries',
        by: { userId: KARIMI.asString(), name: 'کریمی' },
      }),
    ]);
    expect(statuses.dispatched).toEqual([
      expect.any(ProformaDeliveriesRegistered),
    ]);
  });

  it('refuses a stale version', async () => {
    const { sut } = makeSut();
    await sut.execute(save(0, [delivery(1, null)]));

    await expect(
      sut.execute(save(0, [delivery(1, '2026-12-26')])),
    ).rejects.toBeInstanceOf(ProformaChanged);
  });

  it('refuses a delivery dated before the pro-forma, saving nothing', async () => {
    const { sut, statuses } = makeSut();

    await expect(
      sut.execute(save(0, [delivery(1, '2026-11-22')])),
    ).rejects.toBeInstanceOf(DeliveryDateBeforeProforma);
    expect(statuses.saves).toBe(0);
  });

  it('refuses a reference the sales data does not have', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(save(0, [], 'ref-unknown')),
    ).rejects.toBeInstanceOf(ProformaNotFound);
  });
});
