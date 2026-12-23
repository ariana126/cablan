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
import { FollowUp, followUps } from '@finance/domain/value/follow-ups';
import { Clock } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { readSalesStanding } from '../sales-standing';
import { ListFollowUpsQuery } from './list-follow-ups.query';

/**
 * «پیگیری‌ها» (area 8, design §5.1): where sales stand, read once as the
 * sales plan reads it (`readSalesStanding`), and `followUps` deciding what
 * needs someone — so the two agree on every item they share. Reading never
 * writes. `SalesDataUnavailable` propagates.
 */
@QueryHandler(ListFollowUpsQuery)
export class ListFollowUpsHandler implements IQueryHandler<ListFollowUpsQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusReader,
    private readonly obligations: ProformaObligationReader,
    private readonly accounts: CustomerAccountReader,
    private readonly agreements: InvoiceAgreementReader,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<FollowUp[]> {
    return followUps(
      await readSalesStanding({
        salesDocuments: this.salesDocuments,
        startDates: this.startDates,
        statuses: this.statuses,
        obligations: this.obligations,
        accounts: this.accounts,
        agreements: this.agreements,
        clock: this.clock,
      }),
    );
  }
}
