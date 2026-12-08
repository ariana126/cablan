import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { ListProformasQuery } from './list-proformas.query';

/**
 * The pro-formas finance sees: series 20 (the port's promise) from the start
 * date on (the domain's rule, applied here whatever the port answered),
 * newest first — by date, then by number. `SalesDataUnavailable` propagates.
 */
@QueryHandler(ListProformasQuery)
export class ListProformasHandler implements IQueryHandler<ListProformasQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
  ) {}

  async execute(): Promise<ProformaSummary[]> {
    const start = this.startDates.current();
    const proformas = await this.salesDocuments.proformasSince(start);
    return proformas
      .filter((proforma) => start.includes(proforma.date))
      .toSorted(newestFirst);
  }
}

function newestFirst(left: ProformaSummary, right: ProformaSummary): number {
  if (left.date.isAfter(right.date)) return -1;
  if (left.date.isBefore(right.date)) return 1;
  return right.number.localeCompare(left.number, 'en', { numeric: true });
}
