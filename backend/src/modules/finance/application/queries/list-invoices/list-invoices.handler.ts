import { InvoiceAgreementReader } from '@finance/application/service/invoice-agreement.reader';
import { ProformaObligationReader } from '@finance/application/service/proforma-obligation.reader';
import { ReturnDecisionReader } from '@finance/application/service/return-decision.reader';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { accountObligations } from '../account-obligations';
import { InvoiceListItem } from '../invoice.read-model';
import { invoiceItem } from '../invoice-item';
import { SalesReturns } from '../sales-returns';
import { ListInvoicesQuery } from './list-invoices.query';

/**
 * «فاکتورهای بدون پیش‌فاکتور» (area 3b, design §5.1): every invoice from the
 * start date on with a part no pro-forma stands behind, and every one with
 * terms in force whatever became of it — newest first, by date, then by
 * number, those the sales data no longer holds last. One read of the
 * unlinked invoices, one of those with terms not among them, one of the
 * agreements, one of every sales return and one of the decisions in force
 * (area 7), one of what is settled of them, and one of the receipts that
 * settled them — each only when there is something to ask.
 */
@QueryHandler(ListInvoicesQuery)
export class ListInvoicesHandler implements IQueryHandler<ListInvoicesQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly agreements: InvoiceAgreementReader,
    private readonly settlements: ObligationSettlements,
    private readonly obligations: ProformaObligationReader,
    private readonly returnDecisions: ReturnDecisionReader,
  ) {}

  async execute(): Promise<InvoiceListItem[]> {
    const start = this.startDates.current();
    const answered =
      await this.salesDocuments.invoicesWithoutProformaSince(start);
    const unlinked = answered.filter(
      (invoice) => start.includes(invoice.date) && invoice.amount > 0n,
    );
    const agreements = await this.agreements.withTerms();
    const elsewhere = agreements
      .map((agreement) => agreement.reference)
      .filter(
        (reference) =>
          !unlinked.some((invoice) => invoice.reference === reference),
      );
    const others =
      elsewhere.length === 0
        ? []
        : await this.salesDocuments.invoicesByReferences(elsewhere, start);
    const invoices = new Map(
      [
        ...unlinked,
        ...others.filter((invoice) => start.includes(invoice.date)),
      ].map((invoice) => [invoice.reference, invoice]),
    );
    const records = new Map(
      agreements.map((agreement) => [agreement.reference, agreement]),
    );
    const shown = new Set([...invoices.keys(), ...records.keys()]);
    const parts = await this.salesDocuments.returnsSince(start);
    const inForce = await this.returnDecisions.inForce();
    const decisions = inForce.filter(({ invoiceReference }) =>
      shown.has(invoiceReference),
    );
    // Only an invoice a return gave credit on can owe again.
    const proformas = [
      ...new Set(
        decisions.flatMap(({ credit, proformaReference }) =>
          credit > 0n && proformaReference !== null ? [proformaReference] : [],
        ),
      ),
    ];
    const settlements = await this.settlements.activeOn([
      ...agreements.map(({ reference }) => ({
        document: 'invoice' as const,
        reference,
      })),
      ...proformas.map((reference) => ({
        document: 'proforma' as const,
        reference,
      })),
    ]);
    const settled = settlements.filter(
      ({ source }) => source.document === 'invoice',
    );
    const allocated = SettledObligations.of(settled).receiptReferences();
    const receipts =
      allocated.length === 0
        ? []
        : await this.salesDocuments.receiptsByReferences(allocated);
    const returns = new SalesReturns({
      start,
      parts,
      decisions,
      obligations: accountObligations(
        await this.obligations.obligationsOf(proformas),
        agreements,
        [],
      ),
      settlements,
    });
    return [...shown]
      .map((reference) =>
        invoiceItem(
          reference,
          invoices.get(reference) ?? null,
          records.get(reference) ?? { terms: null, obligations: [] },
          SettledObligations.of(
            settled.filter(({ source }) => source.reference === reference),
          ),
          receipts,
          returns.documentFlagsOf(returns.ofInvoice(reference)),
        ),
      )
      .toSorted(newestFirst);
  }
}

/** By date, then number, newest first; those not in the sales data last, by reference. */
function newestFirst(left: InvoiceListItem, right: InvoiceListItem): number {
  if (left.invoice === null || right.invoice === null) {
    if (left.invoice !== null) return -1;
    if (right.invoice !== null) return 1;
    return numeric(right.reference, left.reference);
  }
  if (left.invoice.date.isAfter(right.invoice.date)) return -1;
  if (left.invoice.date.isBefore(right.invoice.date)) return 1;
  return numeric(right.invoice.number, left.invoice.number);
}

function numeric(left: string, right: string): number {
  return left.localeCompare(right, 'en', { numeric: true });
}
