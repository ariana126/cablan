import { ProformaStatusReader } from '@finance/application/service/proforma-status.reader';
import { SalesInvoiceNotFound } from '@finance/domain/exceptions/sales-invoice-not-found.exception';
import { InvoiceAgreement } from '@finance/domain/invoice-agreement.aggregate';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import { InvoiceAgreementRepository } from '@finance/domain/service/invoice-agreement.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { Obligation } from '@finance/domain/value/obligation';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { InvoiceDetail, OpenProforma } from '../invoice.read-model';
import { invoiceItem } from '../invoice-item';
import { settlementDetails } from '../settlement-details';
import { GetInvoiceQuery } from './get-invoice.query';

/**
 * One invoice's page (area 3b, design §5.1, §5.5): the list's item, its
 * terms, obligations and history, what may be done with it, and the
 * customer's pro-formas it may really belong to. It is found while the list
 * shows it, or once anything was ever saved of it — else
 * `SalesInvoiceNotFound`. One read each of the invoice, of the receipts that
 * paid it and of the pro-formas, the last two only when there is something
 * to ask.
 */
@QueryHandler(GetInvoiceQuery)
export class GetInvoiceHandler implements IQueryHandler<GetInvoiceQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly agreements: InvoiceAgreementRepository,
    private readonly settlements: ObligationSettlements,
    private readonly statuses: ProformaStatusReader,
  ) {}

  async execute({ reference }: GetInvoiceQuery): Promise<InvoiceDetail> {
    const start = this.startDates.current();
    const answered = await this.salesDocuments.invoicesByReferences(
      [reference],
      start,
    );
    const invoice =
      answered.find(
        (each) => each.reference === reference && start.includes(each.date),
      ) ?? null;
    const unlinked = invoice !== null && invoice.amount > 0n;
    const stored = await this.agreements.find(reference);
    if (!unlinked && stored === null) throw new SalesInvoiceNotFound(reference);
    const agreement = stored ?? InvoiceAgreement.untouched(reference);
    const settled = SettledObligations.of(
      await this.settlements.activeOn([{ document: 'invoice', reference }]),
    );
    const allocated = settled.receiptReferences();
    const receipts =
      allocated.length === 0
        ? []
        : await this.salesDocuments.receiptsByReferences(allocated);
    const terms = agreement.terms();
    const obligations = agreement.obligations();
    const details = settlementDetails(obligations, settled, receipts);
    const nothingSettled = settled.settledAmong(obligations).length === 0;
    return {
      ...invoiceItem(
        reference,
        invoice,
        { terms, obligations },
        settled,
        receipts,
      ),
      version: agreement.version(),
      terms,
      obligations: obligations.toSorted(inReadingOrder).map((obligation) => ({
        obligation,
        settlement: details.get(obligation.id.asString())!,
      })),
      openProformas: await this.openProformasOf(invoice),
      canSaveTerms: unlinked && nothingSettled,
      canRemoveTerms: terms !== null && nothingSettled,
      history: agreement.history().toReversed(),
    };
  }

  /**
   * The customer's approved or closed pro-formas not fully invoiced: what is
   * active of each less what its invoices already converted, above 0.
   */
  private async openProformasOf(
    invoice: UnlinkedInvoice | null,
  ): Promise<OpenProforma[]> {
    const detailCode = invoice?.customer?.detailCode ?? null;
    if (detailCode === null) return [];
    const start = this.startDates.current();
    const proformas = await this.salesDocuments.proformasSince(start);
    const rows = await this.statuses.currentStatuses();
    const records = new Map(rows.map((row) => [row.reference, row]));
    return proformas
      .filter(
        (proforma) =>
          proforma.customer?.detailCode === detailCode &&
          start.includes(proforma.date),
      )
      .flatMap(({ reference, number }): OpenProforma[] => {
        const record = records.get(reference);
        if (record?.status !== 'approved' && record?.status !== 'closed') {
          return [];
        }
        const invoiced = record.activeConversions
          .map((conversion) => conversion.invoiceAmount)
          .reduce((total, amount) => total + amount, 0n);
        const amount = record.activeObligationsTotal - invoiced;
        return amount > 0n
          ? [{ proformaReference: reference, proformaNumber: number, amount }]
          : [];
      })
      .toSorted((left, right) =>
        left.proformaNumber.localeCompare(right.proformaNumber, 'en', {
          numeric: true,
        }),
      );
  }
}

/** The active ones, then those out; each in term order, one term's most recently out first. */
function inReadingOrder(left: Obligation, right: Obligation): number {
  if (left.isActive() !== right.isActive()) return left.isActive() ? -1 : 1;
  return (
    left.termPosition - right.termPosition ||
    (right.outVersion ?? 0) - (left.outVersion ?? 0)
  );
}
