import { ProformaObligationReader } from '@finance/application/service/proforma-obligation.reader';
import { ProformaStatusReader } from '@finance/application/service/proforma-status.reader';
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
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import {
  bouncedChequeFlags,
  invoiceFlags,
  proformaFlags,
  settlementFlags,
} from '@finance/domain/value/proforma-flags';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { bounceOf } from '@finance/domain/value/receipt';
import {
  ActiveSettlement,
  SettledObligations,
} from '@finance/domain/value/settled-obligations';
import { Clock } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { accountObligations } from '../account-obligations';
import { ProformaListItem } from '../proforma.read-model';
import { SalesReturns } from '../sales-returns';
import { ListProformasQuery } from './list-proformas.query';

/**
 * The pro-formas finance sees: series 20 (the port's promise) from the start
 * date on (the domain's rule, applied here whatever the port answered),
 * newest first — by date, then by number — every status. One read of the
 * sales data's pro-formas, one of its linked invoices (area 3 — never one
 * per pro-forma), one of the status records and (area 4) one of the active
 * settlements on their obligations, for `customer-mismatch`, matched by
 * reference, and (area 5) one of the receipts allocated to them, when there
 * is any, for the bounced cheques' flags, and
 * (area 7) one of every sales return, one of the decisions in force; a pro-forma without a record is awaiting. Flags are as of today in Tehran
 * and, for the settlement's, the final amount the sales data reads now.
 * `SalesDataUnavailable` propagates.
 */
@QueryHandler(ListProformasQuery)
export class ListProformasHandler implements IQueryHandler<ListProformasQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusReader,
    private readonly settlements: ObligationSettlements,
    private readonly clock: Clock,
    private readonly obligations: ProformaObligationReader,
    private readonly returnDecisions: ReturnDecisionReader,
  ) {}

  async execute(): Promise<ProformaListItem[]> {
    const start = this.startDates.current();
    const proformas = await this.salesDocuments.proformasSince(start);
    const invoices = await this.salesDocuments.invoicesLinkedSince(start);
    const rows = await this.statuses.currentStatuses();
    const settled = await this.settlements.activeOn(
      proformas.map(({ reference }) => ({ document: 'proforma', reference })),
    );
    const allocated = SettledObligations.of(settled).receiptReferences();
    const receipts =
      allocated.length === 0
        ? []
        : await this.salesDocuments.receiptsByReferences(allocated);
    const bounces = new Map(
      receipts.map((receipt) => [receipt.reference, bounceOf(receipt)]),
    );
    const settledByProforma = new Map<string, ActiveSettlement[]>();
    for (const settlement of settled) {
      settledByProforma.set(settlement.source.reference, [
        ...(settledByProforma.get(settlement.source.reference) ?? []),
        settlement,
      ]);
    }
    const linked = new Map<string, LinkedInvoice[]>();
    for (const invoice of invoices) {
      linked.set(invoice.proformaReference, [
        ...(linked.get(invoice.proformaReference) ?? []),
        invoice,
      ]);
    }
    const returns = await this.salesReturns(start, settled);
    const records = new Map(rows.map((row) => [row.reference, row]));
    const today = CalendarDate.inTehranOf(this.clock.now());
    return proformas
      .filter((proforma) => start.includes(proforma.date))
      .toSorted(newestFirst)
      .map((proforma) => {
        const record = records.get(proforma.reference);
        const status = record?.status ?? 'awaiting';
        const approvalDate = record?.approvalDate ?? null;
        const settlements = settledByProforma.get(proforma.reference) ?? [];
        return {
          proforma,
          status,
          approvalDate,
          flags: [
            ...proformaFlags(proforma, status, today),
            ...(record ? settlementFlags(record, proforma.finalAmount) : []),
            ...invoiceFlags(
              linked.get(proforma.reference) ?? [],
              record?.activeConversions ?? [],
            ),
            ...(SettledObligations.of(settlements).fromAccountOtherThan(
              proforma.customer?.detailCode ?? null,
            )
              ? (['customer-mismatch'] as const)
              : []),
            ...bouncedChequeFlags(
              settlements,
              (reference) => bounces.get(reference) ?? null,
            ),
            ...returns.documentFlagsOf(returns.ofProforma(proforma.reference)),
          ],
        };
      });
  }

  /** (Area 7) every return and decision, with the obligations of the pro-formas some credit was given on: only those can owe again. */
  private async salesReturns(
    start: FinanceStartDate,
    settlements: readonly ActiveSettlement[],
  ): Promise<SalesReturns> {
    const parts = await this.salesDocuments.returnsSince(start);
    const decisions = await this.returnDecisions.inForce();
    const credited = decisions.flatMap(({ credit, proformaReference }) =>
      credit > 0n && proformaReference !== null ? [proformaReference] : [],
    );
    const obligations = await this.obligations.obligationsOf([
      ...new Set(credited),
    ]);
    return new SalesReturns({
      start,
      parts,
      decisions,
      obligations: accountObligations(obligations, []),
      settlements,
    });
  }
}

function newestFirst(left: ProformaSummary, right: ProformaSummary): number {
  if (left.date.isAfter(right.date)) return -1;
  if (left.date.isBefore(right.date)) return 1;
  return right.number.localeCompare(left.number, 'en', { numeric: true });
}
