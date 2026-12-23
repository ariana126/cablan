import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import { InvoiceAgreementReader } from '@finance/application/service/invoice-agreement.reader';
import { ProformaObligationReader } from '@finance/application/service/proforma-obligation.reader';
import { ProformaStatusReader } from '@finance/application/service/proforma-status.reader';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { PlanPeriod, planPeriods } from '@finance/domain/value/plan-periods';
import {
  planAmounts,
  PlanCustomer,
  PlanEntry,
  salesPlan,
} from '@finance/domain/value/sales-plan';
import { Clock } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { SalesPlan } from '../sales-plan.read-model';
import { readSalesStanding } from '../sales-standing';
import { GetSalesPlanQuery } from './get-sales-plan.query';

/**
 * «تراز فروش» (area 6): where sales stand, read once (`readSalesStanding`),
 * and `salesPlan` deciding what counts and what is left out. A customer
 * narrows everything but the choice of customers, before the range is
 * chosen. Reading never writes. `SalesDataUnavailable` propagates.
 */
@QueryHandler(GetSalesPlanQuery)
export class GetSalesPlanHandler implements IQueryHandler<GetSalesPlanQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusReader,
    private readonly obligations: ProformaObligationReader,
    private readonly accounts: CustomerAccountReader,
    private readonly agreements: InvoiceAgreementReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetSalesPlanQuery): Promise<SalesPlan> {
    const standing = await readSalesStanding({
      salesDocuments: this.salesDocuments,
      startDates: this.startDates,
      statuses: this.statuses,
      obligations: this.obligations,
      accounts: this.accounts,
      agreements: this.agreements,
      clock: this.clock,
    });
    const all = salesPlan(standing);

    const asked = (detailCode: string | undefined) =>
      query.detailCode === null || detailCode === query.detailCode;
    const entries = all.entries.filter((entry) =>
      asked(entry.customer?.detailCode),
    );
    const withoutTerms = standing.invoicesWithoutTerms.filter((invoice) =>
      asked(invoice.customer?.detailCode),
    );
    const credits = standing.credits.filter(({ customer }) =>
      asked(customer.detailCode),
    );

    const dataUntil = entries.at(-1)?.date ?? null;
    const periods = planPeriods(query.by, query, standing.today, dataUntil);
    const range = { from: periods[0].from, to: periods.at(-1)!.to };
    const inRange = entriesWithin(range, entries);
    return {
      by: query.by,
      ...range,
      dataUntil,
      rows: periods.map((period) => ({
        ...period,
        ...planAmounts(entriesWithin(period, inRange)),
      })),
      totals: planAmounts(inRange),
      entries: inRange,
      decisions: all.decisions.filter((decision) =>
        asked(decision.customer?.detailCode),
      ),
      waiting: {
        unallocated: planAmounts(entries).unallocated,
        credit: sum(credits.map(({ balance }) => balance)),
      },
      invoicesWithoutTerms: {
        count: withoutTerms.length,
        amount: sum(withoutTerms.map((invoice) => invoice.amount)),
      },
      customers: choicesOf(
        [
          ...all.entries,
          ...all.decisions,
          ...standing.invoicesWithoutTerms,
          ...standing.credits,
        ].flatMap(({ customer }) => (customer === null ? [] : [customer])),
      ),
    };
  }
}

function entriesWithin(
  { from, to }: PlanPeriod,
  entries: readonly PlanEntry[],
): PlanEntry[] {
  return entries.filter(
    ({ date }) => !date.isBefore(from) && !date.isAfter(to),
  );
}

/** Each customer once, by name, then code; one the sales data names nowhere last. */
function choicesOf(customers: readonly PlanCustomer[]): PlanCustomer[] {
  const byCode = new Map(
    customers.map(({ detailCode, name }) => [detailCode, { detailCode, name }]),
  );
  return [...byCode.values()].toSorted(
    (left, right) =>
      Number(left.name === null) - Number(right.name === null) ||
      (left.name ?? '').localeCompare(right.name ?? '', 'fa') ||
      left.detailCode.localeCompare(right.detailCode, 'en'),
  );
}

function sum(amounts: readonly bigint[]): bigint {
  return amounts.reduce((total, amount) => total + amount, 0n);
}
