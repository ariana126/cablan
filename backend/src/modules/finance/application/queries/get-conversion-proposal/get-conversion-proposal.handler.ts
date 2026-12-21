import {
  ProformaInvoiceNotFound,
  ProformaNotFound,
} from '@finance/application/exceptions';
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
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { ConversionProposalReading } from '../proforma.read-model';
import { GetConversionProposalQuery } from './get-conversion-proposal.query';

/**
 * The proposal for converting one invoice (area 3, design §5.2), with the
 * invoice as the sales data links it now and the record's version — what
 * the dialog opens with and sends back. Refused as a conversion's checks 1
 * and 4–8 are; reading changes nothing.
 */
@QueryHandler(GetConversionProposalQuery)
export class GetConversionProposalHandler implements IQueryHandler<GetConversionProposalQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusRepository,
  ) {}

  async execute(
    query: GetConversionProposalQuery,
  ): Promise<ConversionProposalReading> {
    const start = this.startDates.current();
    const proforma = await this.salesDocuments.proformaByReference(
      query.reference,
      start,
    );
    if (proforma === null || !start.includes(proforma.date)) {
      throw new ProformaNotFound(query.reference);
    }
    const invoices = await this.salesDocuments.invoicesOfProforma(
      proforma.reference,
      start,
    );
    const invoice = invoices.find(
      (each) => each.reference === query.invoiceReference,
    );
    if (invoice === undefined) {
      throw new ProformaInvoiceNotFound(
        query.reference,
        query.invoiceReference,
      );
    }
    const record =
      (await this.statuses.find(proforma.reference)) ??
      ProformaStatus.untouched(proforma.reference);
    return {
      invoice,
      proposal: record.proposeConversion(invoice, proforma),
      version: record.version(),
    };
  }
}
