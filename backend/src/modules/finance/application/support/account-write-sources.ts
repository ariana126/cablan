import { InvoiceAgreementReader } from '@finance/application/service/invoice-agreement.reader';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { FinanceStartDates } from '@finance/domain/service/finance-start-dates.port';
import { InvoiceAgreementRepository } from '@finance/domain/service/invoice-agreement.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { UnitOfWork } from '@framework/application';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { Clock, DisplayNameProvider, Identity } from '@framework/domain';

import { CONVERSION_PROFORMA } from './conversion-fixtures';
import { FixedClock } from './fixed-clock';
import { FixedFinanceStartDates } from './fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from './in-memory-customer-account-repository';
import { InMemoryInvoiceAgreementRepository } from './in-memory-invoice-agreement-repository';
import { InMemoryProformaStatusRepository } from './in-memory-proforma-status-repository';
import { StubDisplayNameProvider } from './stub-display-name-provider';
import { StubSalesDocuments } from './stub-sales-documents';

/** 1405/10/10 10:00 in Tehran. */
export const ACCOUNT_NOW = new Date('2026-12-31T06:30:00.000Z');
export const KARIMI = Identity.fromString(
  '00000000-0000-4000-8000-000000000008',
);

/**
 * What every account write handler reads, in memory: area 3's pro-forma
 * answered, no receipt yet. The sales data refuses a read while the unit of
 * work holding the customer lock is open (design §5.8), so every handler
 * spec proves it reads Nosa before the lock.
 */
export function accountWriteSources() {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(CONVERSION_PROFORMA);
  const unitOfWork = new ImmediateUnitOfWork();
  salesDocuments.refusesReadsWhile(() => unitOfWork.isOpen());
  return {
    salesDocuments,
    startDates: new FixedFinanceStartDates(
      FinanceStartDate.fromString('2026-10-23'),
    ),
    accounts: new InMemoryCustomerAccountRepository(),
    statuses: new InMemoryProformaStatusRepository(),
    agreements: new InMemoryInvoiceAgreementRepository(),
    displayNames: new StubDisplayNameProvider().name(KARIMI, 'کریمی'),
    clock: new FixedClock(ACCOUNT_NOW),
    unitOfWork,
  };
}

export type AccountWriteFakes = ReturnType<typeof accountWriteSources>;

/** An account write handler over the fakes, in the constructor order they all share. */
export function accountHandler<T>(
  Handler: new (
    salesDocuments: SalesDocuments,
    startDates: FinanceStartDates,
    accounts: CustomerAccountRepository,
    statuses: ProformaStatusRepository,
    agreements: InvoiceAgreementRepository,
    agreementRows: InvoiceAgreementReader,
    settlements: ObligationSettlements,
    displayNames: DisplayNameProvider,
    clock: Clock,
    unitOfWork: UnitOfWork,
  ) => T,
  fakes: AccountWriteFakes,
): T {
  return new Handler(
    fakes.salesDocuments,
    fakes.startDates,
    fakes.accounts,
    fakes.statuses,
    fakes.agreements,
    fakes.agreements,
    fakes.accounts,
    fakes.displayNames,
    fakes.clock,
    fakes.unitOfWork,
  );
}
