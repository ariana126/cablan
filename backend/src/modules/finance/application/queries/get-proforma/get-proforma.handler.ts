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
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { proformaFlags } from '@finance/domain/value/proforma-flags';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { Clock } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import {
  ObligationInvoices,
  ProformaDetail,
  ProformaInvoice,
} from '../proforma.read-model';
import { GetProformaQuery } from './get-proforma.query';

/**
 * One pro-forma's page: its facts from the sales data now (Nosa's payment
 * terms among them), its record (or awaiting, untouched) — the moves allowed
 * now, its history newest first, its version, its terms resolved against
 * the final amount now, its deliveries and its obligations, and (area 3)
 * the invoices the sales data links to it now (one more read). Reading never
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
    const linked = await this.salesDocuments.invoicesOfProforma(
      proforma.reference,
      start,
    );
    const today = CalendarDate.inTehranOf(this.clock.now());
    const obligations = record.obligationsInReadingOrder();
    return {
      proforma,
      status: record.status(),
      approvalDate: record.approvalDate(),
      flags: [
        ...proformaFlags(proforma, record.status(), today),
        ...record.settlementFlags(proforma.finalAmount),
        ...record.invoiceFlags(linked),
      ],
      allowedMoves: record.allowedMoves(),
      history: record.moves().toReversed(),
      version: record.version(),
      settlement: record.resolvedSettlement(proforma.finalAmount),
      deliveries: record.deliveries().list(),
      obligations,
      invoices: invoicesOf(record, proforma, linked),
      obligationInvoices: new Map(
        obligations.flatMap((obligation): [string, ObligationInvoices][] => {
          const invoice = record.invoiceOf(obligation);
          const outInvoice = record.outInvoiceOf(obligation);
          return invoice === null && outInvoice === null
            ? []
            : [[obligation.id.asString(), { invoice, outInvoice }]];
        }),
      ),
      invoiceNumbers: new Map(
        linked.map((invoice) => [invoice.reference, invoice.number]),
      ),
    };
  }
}

/** The linked invoices by date then number, then the unlinked ones an active conversion keeps. */
function invoicesOf(
  record: ProformaStatus,
  proforma: ProformaSummary,
  linked: readonly LinkedInvoice[],
): ProformaInvoice[] {
  const approved = record.status() === 'approved';
  const shown = linked
    .toSorted(
      (left, right) =>
        (left.date.isBefore(right.date) ? -1 : 0) ||
        (left.date.isAfter(right.date) ? 1 : 0) ||
        left.number.localeCompare(right.number, 'en', { numeric: true }),
    )
    .map((invoice): ProformaInvoice => {
      const converted = record.isConverted(invoice.reference);
      return {
        reference: invoice.reference,
        number: invoice.number,
        date: invoice.date,
        amountForProforma: invoice.amountForProforma,
        totalAmount: invoice.totalAmount,
        linked: true,
        status: converted ? 'converted' : 'not-converted',
        canConvert: record.mayConvert(invoice, proforma),
        canUndo: converted && approved,
      };
    });
  const unlinked = record
    .activeConversions()
    .filter(
      (conversion) =>
        !linked.some(
          (invoice) => invoice.reference === conversion.invoiceReference,
        ),
    )
    .map(
      (conversion): ProformaInvoice => ({
        reference: conversion.invoiceReference,
        number: null,
        date: null,
        amountForProforma: null,
        totalAmount: null,
        linked: false,
        status: 'converted',
        canConvert: false,
        canUndo: approved,
      }),
    );
  return [...shown, ...unlinked];
}
