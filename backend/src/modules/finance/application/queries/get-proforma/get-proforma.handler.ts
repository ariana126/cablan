import { ProformaNotFound } from '@finance/application/exceptions';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { stillOwed } from '@finance/domain/value/account-amounts';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { Obligation } from '@finance/domain/value/obligation';
import {
  bouncedChequeFlags,
  ProformaFlag,
  proformaFlags,
} from '@finance/domain/value/proforma-flags';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { bounceOf, Receipt } from '@finance/domain/value/receipt';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { Clock } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import {
  ObligationInvoices,
  ObligationSettlementDetail,
  ProformaDetail,
  ProformaInvoice,
} from '../proforma.read-model';
import { receiptReference } from '../receipt-references';
import { GetProformaQuery } from './get-proforma.query';

/**
 * One pro-forma's page: its facts from the sales data now (Nosa's payment
 * terms among them), its record (or awaiting, untouched) — the moves allowed
 * now, its history newest first, its version, its terms resolved against
 * the final amount now, its deliveries and its obligations, and (area 3)
 * the invoices the sales data links to it now (one more read), and (area 4)
 * what the customer accounts settled of each firm obligation, with the
 * receipts the allocations name (one read of each, the receipts' only when
 * there is an allocation) the `customer-mismatch` flag and the bounced cheques' (area 5). Reading never
 * creates or changes an obligation. A reference not in the sales data now (series 20, from the
 * start date on) is `ProformaNotFound` — even when a record of it is kept.
 */
@QueryHandler(GetProformaQuery)
export class GetProformaHandler implements IQueryHandler<GetProformaQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusRepository,
    private readonly settlements: ObligationSettlements,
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
    const settled = SettledObligations.of(
      await this.settlements.activeOn([proforma.reference]),
    );
    const receipts = await this.receiptsSettling(settled);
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
        ...customerFlags(proforma, settled),
        ...bouncedChequeFlags(settled.list(), (reference) =>
          bounceOf(
            receipts.find((receipt) => receipt.reference === reference) ?? null,
          ),
        ),
      ],
      allowedMoves: record.allowedMoves(settled),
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
      obligationSettlements: settlementsOf(obligations, settled, receipts),
    };
  }

  /** The receipts the allocations name, as the sales data holds them now — no read when there is none. */
  private async receiptsSettling(
    settled: SettledObligations,
  ): Promise<Receipt[]> {
    const references = settled.receiptReferences();
    if (references.length === 0) return [];
    return this.salesDocuments.receiptsByReferences(references);
  }
}

/** Area 4's `customer-mismatch`: settlements from an account other than the pro-forma's customer's now. */
function customerFlags(
  proforma: ProformaSummary,
  settled: SettledObligations,
): ProformaFlag[] {
  return settled.fromAccountOtherThan(proforma.customer?.detailCode ?? null)
    ? ['customer-mismatch']
    : [];
}

/** Each firm obligation's settled and still-owed amounts and its settlements (design §5.2). */
function settlementsOf(
  obligations: readonly Obligation[],
  settled: SettledObligations,
  receipts: readonly Receipt[],
): Map<string, ObligationSettlementDetail> {
  return new Map(
    obligations
      .filter((obligation) => obligation.kind === 'firm')
      .map((obligation) => {
        const id = obligation.id.asString();
        const amount = settled.settledOn(id);
        return [
          id,
          {
            settled: amount,
            stillOwed: stillOwed(obligation.amount, amount),
            settlements: settled.on(id).map((settlement) => ({
              id: settlement.id,
              kind: settlement.kind,
              amount: settlement.amount,
              accountDetailCode: settlement.accountDetailCode,
              receipt:
                settlement.receiptReference === null
                  ? null
                  : receiptReference(settlement.receiptReference, receipts),
            })),
          },
        ];
      }),
  );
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
