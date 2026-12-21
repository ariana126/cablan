import { ProformaNotFound } from '@finance/application/exceptions';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { obligationsInReadingOrder } from '@finance/domain/value/obligation';
import { proformaFlags } from '@finance/domain/value/proforma-flags';
import { Clock } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { ProformaDetail } from '../proforma.read-model';
import { GetProformaQuery } from './get-proforma.query';

/**
 * One pro-forma's page: its facts from the sales data now (Nosa's payment
 * terms among them), its record (or awaiting, untouched) — the moves allowed
 * now, its history newest first, its version, its terms resolved against
 * the final amount now, its deliveries and its obligations. Reading never
 * creates or changes an obligation. A reference not in the sales data now (series 20, from the
 * start date on) is `ProformaNotFound` — even when a record of it is kept.
 */
@QueryHandler(GetProformaQuery)
export class GetProformaHandler implements IQueryHandler<GetProformaQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusRepository,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetProformaQuery): Promise<ProformaDetail> {
    const start = this.startDates.current();
    const proforma = await this.salesDocuments.proformaByReference(
      query.reference,
      start,
    );
    if (proforma === null || !start.includes(proforma.date)) {
      throw new ProformaNotFound(query.reference);
    }
    // By the source's own key, as `MoveProformaHandler` saves it.
    const record =
      (await this.statuses.find(proforma.reference)) ??
      ProformaStatus.untouched(proforma.reference);
    const today = CalendarDate.inTehranOf(this.clock.now());
    return {
      proforma,
      status: record.status(),
      approvalDate: record.approvalDate(),
      flags: [
        ...proformaFlags(proforma, record.status(), today),
        ...record.settlementFlags(proforma.finalAmount),
      ],
      allowedMoves: record.allowedMoves(),
      history: record.moves().toReversed(),
      version: record.version(),
      settlement: record.resolvedSettlement(proforma.finalAmount),
      deliveries: record.deliveries().list(),
      obligations: obligationsInReadingOrder(record.obligations()),
    };
  }
}
