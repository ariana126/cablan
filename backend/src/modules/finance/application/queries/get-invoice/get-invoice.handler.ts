import { ProformaObligationReader } from '@finance/application/service/proforma-obligation.reader';
import {
  ProformaStatusReader,
  ProformaStatusRow,
} from '@finance/application/service/proforma-status.reader';
import { ReturnDecisionReader } from '@finance/application/service/return-decision.reader';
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
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { Obligation } from '@finance/domain/value/obligation';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { bounceOf } from '@finance/domain/value/receipt';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';
import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { AccountDocuments, accountObligations } from '../account-obligations';
import { InvoiceDetail, OpenProforma } from '../invoice.read-model';
import { invoiceItem } from '../invoice-item';
import {
  proformasOfCases,
  returnReadings,
  SalesReturns,
} from '../sales-returns';
import { settlementDetails } from '../settlement-details';
import { GetInvoiceQuery } from './get-invoice.query';

/**
 * One invoice's page (area 3b, design §5.1, §5.5): the list's item, its
 * terms, obligations and history, what may be done with it, and the
 * customer's pro-formas it may really belong to. It is found while the list
 * shows it, while a return of it was made (area 7: an invoice wholly behind
 * pro-formas too, and one the sales data lost while a decision in force names
 * it), or once anything was ever saved of it — else
 * `SalesInvoiceNotFound`. One read each of the invoice, of the returns, of
 * the receipts that paid it and of the pro-formas, the last two only when
 * there is something to ask.
 */
@QueryHandler(GetInvoiceQuery)
export class GetInvoiceHandler implements IQueryHandler<GetInvoiceQuery> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly agreements: InvoiceAgreementRepository,
    private readonly settlements: ObligationSettlements,
    private readonly statuses: ProformaStatusReader,
    private readonly obligations: ProformaObligationReader,
    private readonly returnDecisions: ReturnDecisionReader,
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
    const parts = await this.salesDocuments.returnsSince(start);
    const inForce = await this.returnDecisions.inForce();
    const decisions = inForce.filter(
      (decision) => decision.invoiceReference === reference,
    );
    // Which cases are the invoice's depends on nothing they owe.
    const cases = new SalesReturns({
      start,
      parts,
      decisions,
      obligations: [],
      settlements: [],
    }).ofInvoice(reference);
    // A decision keeps the page of an invoice the sales data lost: the account links to it.
    const returned =
      decisions.length > 0 || (invoice !== null && cases.length > 0);
    if (!unlinked && !returned && stored === null) {
      throw new SalesInvoiceNotFound(reference);
    }
    const agreement = stored ?? InvoiceAgreement.untouched(reference);
    const behind = proformasOfCases(cases);
    const settlements = await this.settlements.activeOn([
      { document: 'invoice', reference },
      ...behind.map((proforma) => ({
        document: 'proforma' as const,
        reference: proforma,
      })),
    ]);
    const settled = SettledObligations.of(
      settlements.filter(({ source }) => source.document === 'invoice'),
    );
    const allocated = SettledObligations.of(settlements).receiptReferences();
    const receipts =
      allocated.length === 0
        ? []
        : await this.salesDocuments.receiptsByReferences(allocated);
    const terms = agreement.terms();
    const obligations = agreement.obligations();
    // An invoice wholly behind pro-formas has no other it may belong to.
    const seeksProforma = unlinked || stored !== null;
    const { proformas, records } = await this.proformasConcerned(
      seeksProforma ? (invoice?.customer?.detailCode ?? null) : null,
      behind,
      start,
    );
    const returns = new SalesReturns({
      start,
      parts,
      decisions,
      obligations: accountObligations(
        await this.obligations.obligationsOf(behind),
        [{ reference, version: agreement.version(), terms, obligations }],
        [],
      ),
      settlements,
    });
    const details = settlementDetails(
      obligations,
      settled,
      receipts,
      (decisionId) => {
        const decision = decisions.find((each) => each.id === decisionId);
        return decision === undefined
          ? null
          : returns.referenceOf(decision, () => null).number;
      },
    );
    const ownReturnDecided = decisions.some(
      (decision) => decision.proformaReference === null,
    );
    const free =
      settled.settledAmong(obligations).length === 0 && !ownReturnDecided;
    return {
      ...invoiceItem(
        reference,
        invoice,
        { terms, obligations },
        settled,
        receipts,
        returns.documentFlagsOf(cases),
      ),
      version: agreement.version(),
      terms,
      obligations: obligations.toSorted(inReadingOrder).map((obligation) => ({
        obligation,
        settlement: details.get(obligation.id.asString())!,
      })),
      openProformas: seeksProforma
        ? openProformasOf(invoice, proformas, records)
        : [],
      canSaveTerms: unlinked && free,
      canRemoveTerms: terms !== null && free,
      returns: returnReadings(returns, cases, {
        documents: new AccountDocuments(
          proformas,
          invoice === null ? [] : [invoice],
        ),
        records,
        withTerms: new Set(terms === null ? [] : [reference]),
        bounceOf: (receiptReference) =>
          bounceOf(
            receipts.find((each) => each.reference === receiptReference) ??
              null,
          ),
        invoiceNumberOf: () => invoice?.number ?? null,
      }),
      history: agreement.history().toReversed(),
    };
  }

  /** The pro-formas from the start date on and every record, read only for an invoice whose customer (`detailCode`) may have an open one or whose returns stand behind some. */
  private async proformasConcerned(
    detailCode: string | null,
    behind: readonly string[],
    start: FinanceStartDate,
  ): Promise<{ proformas: ProformaSummary[]; records: ProformaStatusRow[] }> {
    if (detailCode === null && behind.length === 0) {
      return { proformas: [], records: [] };
    }
    const answered = await this.salesDocuments.proformasSince(start);
    return {
      proformas: answered.filter((proforma) => start.includes(proforma.date)),
      records: await this.statuses.currentStatuses(),
    };
  }
}

/**
 * The customer's approved pro-formas not fully invoiced: what is active of
 * each less what its invoices already converted, above 0. Never a closed
 * one: nothing more is invoiced on it (the business's decision, area 7b).
 */
function openProformasOf(
  invoice: UnlinkedInvoice | null,
  proformas: readonly ProformaSummary[],
  rows: readonly ProformaStatusRow[],
): OpenProforma[] {
  const detailCode = invoice?.customer?.detailCode ?? null;
  if (detailCode === null) return [];
  const records = new Map(rows.map((row) => [row.reference, row]));
  return proformas
    .filter((proforma) => proforma.customer?.detailCode === detailCode)
    .flatMap(({ reference, number }): OpenProforma[] => {
      const record = records.get(reference);
      if (record?.status !== 'approved') return [];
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

/** The active ones, then those out; each in term order, one term's most recently out first. */
function inReadingOrder(left: Obligation, right: Obligation): number {
  if (left.isActive() !== right.isActive()) return left.isActive() ? -1 : 1;
  return (
    left.termPosition - right.termPosition ||
    (right.outVersion ?? 0) - (left.outVersion ?? 0)
  );
}
