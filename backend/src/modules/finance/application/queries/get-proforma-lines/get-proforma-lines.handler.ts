import { ProformaNotFound } from '@finance/application/exceptions';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { proformaLinesTotal } from '@finance/domain/value/proforma-line';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { ProformaLinesReading } from '../proforma.read-model';
import { GetProformaLinesQuery } from './get-proforma-lines.query';

/**
 * The line items of a pro-forma's page, read apart from the rest of it, so
 * that the page still opens when they can't be read. A reference not in the
 * sales data now is `ProformaNotFound`, as for the page itself.
 */
@QueryHandler(GetProformaLinesQuery)
export class GetProformaLinesHandler implements IQueryHandler<GetProformaLinesQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
  ) {}

  async execute(query: GetProformaLinesQuery): Promise<ProformaLinesReading> {
    const lines = await this.salesDocuments.proformaLines(
      query.reference,
      this.startDates.current(),
    );
    if (lines === null) {
      throw new ProformaNotFound(query.reference);
    }
    return { items: lines, total: proformaLinesTotal(lines) };
  }
}
