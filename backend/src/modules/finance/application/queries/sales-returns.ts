import { InvoiceAgreementRow } from '@finance/application/service/invoice-agreement.reader';
import { ProformaStatusRow } from '@finance/application/service/proforma-status.reader';
import { sourceOfReturn } from '@finance/application/service/return-document';
import {
  ObligationSource,
  sameSource,
  stillOwed,
} from '@finance/domain/value/account-amounts';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ChequeBounce } from '@finance/domain/value/cheque-standing';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import {
  invoiceObligationTitle,
  obligationTitle,
} from '@finance/domain/value/obligation';
import { bouncedChequeFlags } from '@finance/domain/value/proforma-flags';
import { ReturnDecisionView } from '@finance/domain/value/return-decision';
import {
  DocumentReturnFlag,
  documentReturnFlags,
  ReturnFlag,
  returnPartFlags,
} from '@finance/domain/value/return-flags';
import { ReturnPart } from '@finance/domain/value/return-part';
import {
  OwingObligation,
  proposeReturn,
} from '@finance/domain/value/return-split';
import {
  ActiveSettlement,
  SettledObligations,
} from '@finance/domain/value/settled-obligations';

import { AccountDocuments, AccountObligationRow } from './account-obligations';
import {
  ReturnBlock,
  ReturnDecisionReading,
  ReturnPartReading,
  ReturnProposalReading,
  ReturnStatus,
  SalesReturnReference,
} from './return-part.read-model';

/** A return part and the decision in force on it: one of the two at least. */
export interface ReturnCase {
  /** As the sales data holds it now, from the start date on. */
  readonly part: ReturnPart | null;
  readonly decision: ReturnDecisionView | null;
  /** Seen from an account the part is not decided on, while another account's decision of it is in force. */
  readonly decidedElsewhere: boolean;
}

/** What a case's flags are computed from. */
export interface SalesReturnSources {
  readonly start: FinanceStartDate;
  /** Every return part the sales data answered. */
  readonly parts: readonly ReturnPart[];
  /** The decisions in force, whichever account made them. */
  readonly decisions: readonly ReturnDecisionView[];
  /** The obligations of the documents the decisions and parts concern. */
  readonly obligations: readonly Pick<
    AccountObligationRow,
    | 'source'
    | 'obligationId'
    | 'termTitle'
    | 'active'
    | 'amount'
    | 'dueDate'
    | 'convertedInvoice'
  >[];
  /** Every account's active settlements on those obligations. */
  readonly settlements: readonly ActiveSettlement[];
}

/**
 * The sales returns as the lists and pages read them (area 7, design §5.5):
 * each part held matched to its decision, each decision whose part is held no
 * more, and their flags — the one reading of both, so a document, its
 * customer's account and the sales plan never disagree on a return.
 */
export class SalesReturns {
  /** Every case, as the documents see them: a part's decision whichever account made it. */
  readonly cases: readonly ReturnCase[];
  private readonly parts: readonly ReturnPart[];
  private readonly settled: SettledObligations;

  constructor(private readonly sources: SalesReturnSources) {
    this.parts = sources.parts.filter((part) =>
      sources.start.includes(part.date),
    );
    this.settled = SettledObligations.of(sources.settlements);
    const { decisions } = sources;
    this.cases = [
      ...this.parts.map((part) => ({
        part,
        decision:
          decisions.find((each) => each.partReference === part.reference) ??
          null,
        decidedElsewhere: false,
      })),
      ...decisions
        .filter((decision) => this.partOf(decision.partReference) === null)
        .map((decision) => ({ part: null, decision, decidedElsewhere: false })),
    ];
  }

  /**
   * The cases of one customer's account: the parts of the customer now, and
   * those its account decided whatever became of them — so a return that
   * moved to another customer is a mismatch on the old account and undecided
   * on the new one.
   */
  ofAccount(detailCode: string): ReturnCase[] {
    return this.cases.flatMap(({ part, decision }): ReturnCase[] => {
      if (decision?.detailCode === detailCode) {
        return [{ part, decision, decidedElsewhere: false }];
      }
      return part?.customer?.detailCode === detailCode
        ? [{ part, decision: null, decidedElsewhere: decision !== null }]
        : [];
    });
  }

  /** The cases of a pro-forma: of every invoice returned from it. */
  ofProforma(reference: string): ReturnCase[] {
    return this.cases.filter((returned) => {
      const source = sourceOfCase(returned);
      return source?.document === 'proforma' && source.reference === reference;
    });
  }

  /** The cases of an invoice: its own parts, and those a pro-forma stands behind. */
  ofInvoice(reference: string): ReturnCase[] {
    return this.cases.filter(
      (returned) => invoiceOfCase(returned) === reference,
    );
  }

  /** What the cases raise on their document, each flag once. */
  documentFlagsOf(cases: readonly ReturnCase[]): DocumentReturnFlag[] {
    return documentReturnFlags(cases.flatMap((each) => this.flagsOf(each)));
  }

  flagsOf({ part, decision }: ReturnCase): ReturnFlag[] {
    return returnPartFlags(
      part,
      decision,
      this.sources.start,
      this.owingOf({ part, decision })
        .map(({ stillOwed: owed }) => owed)
        .reduce((total, owed) => total + owed, 0n),
    );
  }

  /** The active obligations of the case's invoice on its document, and what each still owes, in the order given. */
  owingOf(returned: Pick<ReturnCase, 'part' | 'decision'>): OwingObligation[] {
    const source = sourceOfCase(returned);
    const invoice = invoiceOfCase(returned);
    if (source === null || invoice === null) return [];
    return this.sources.obligations
      .filter(
        (row) =>
          row.active &&
          sameSource(row.source, source) &&
          (source.document === 'invoice' || row.convertedInvoice === invoice),
      )
      .map((row) => ({
        id: row.obligationId,
        title: row.termTitle,
        dueDate: row.dueDate,
        stillOwed: stillOwed(
          row.amount,
          this.settled.settledOn(row.obligationId),
        ),
      }));
  }

  /** The active settlements of the case's document, and those of its invoice's obligations alone. */
  settlementsOf(returned: ReturnCase): {
    ofDocument: ActiveSettlement[];
    ofInvoice: ActiveSettlement[];
  } {
    const source = sourceOfCase(returned);
    const ofDocument = this.sources.settlements.filter(
      (each) => source !== null && sameSource(each.source, source),
    );
    const owing = new Set(this.owingOf(returned).map(({ id }) => id));
    return {
      ofDocument,
      ofInvoice: ofDocument.filter((each) => owing.has(each.obligationId)),
    };
  }

  /** The return a decision was made on, as a history or a settlement names it. */
  referenceOf(
    decision: ReturnDecisionView,
    invoiceNumberOf: (reference: string) => string | null,
  ): SalesReturnReference {
    const part = this.partOf(decision.partReference);
    return {
      reference: decision.partReference,
      number: part?.number ?? null,
      invoice: {
        reference: decision.invoiceReference,
        number:
          part?.invoice?.number ?? invoiceNumberOf(decision.invoiceReference),
      },
    };
  }

  private partOf(reference: string): ReturnPart | null {
    return this.parts.find((part) => part.reference === reference) ?? null;
  }
}

/** The pro-formas the cases concern, each once. */
export function proformasOfCases(cases: readonly ReturnCase[]): string[] {
  return [
    ...new Set(
      cases.flatMap((returned) => {
        const source = sourceOfCase(returned);
        return source?.document === 'proforma' ? [source.reference] : [];
      }),
    ),
  ];
}

/** The document the case's invoice owes through: where it was decided, else the part's. */
export function sourceOfCase({
  part,
  decision,
}: Pick<ReturnCase, 'part' | 'decision'>): ObligationSource | null {
  if (decision === null) return part === null ? null : sourceOfReturn(part);
  return decision.proformaReference === null
    ? { document: 'invoice', reference: decision.invoiceReference }
    : { document: 'proforma', reference: decision.proformaReference };
}

/** The reference of the invoice returned; `null` when it was not found. */
export function invoiceOfCase({
  part,
  decision,
}: Pick<ReturnCase, 'part' | 'decision'>): string | null {
  return decision?.invoiceReference ?? part?.invoice?.reference ?? null;
}

/** The invoices whose own terms are in force: those a return can be decided on. */
export function withTermsInForce(
  agreements: readonly Pick<InvoiceAgreementRow, 'reference' | 'terms'>[],
): ReadonlySet<string> {
  return new Set(
    agreements
      .filter(({ terms }) => terms !== null)
      .map((row) => row.reference),
  );
}

/** What a page shows of its returns beyond their flags. */
export interface ReturnPageSources {
  /** The parts' documents, as the sales data holds them now. */
  readonly documents: AccountDocuments;
  /** The records of the parts' pro-formas. */
  readonly records: readonly Pick<
    ProformaStatusRow,
    'reference' | 'status' | 'version' | 'activeConversions'
  >[];
  /** The invoices with terms of their own in force. */
  readonly withTerms: ReadonlySet<string>;
  readonly bounceOf: (receiptReference: string) => ChequeBounce | null;
  /** An invoice's number, for a return the sales data no longer holds. */
  readonly invoiceNumberOf: (reference: string) => string | null;
}

/** The cases as a page shows them: by date (newest first), return number, then invoice number; those the sales data no longer holds last. */
export function returnReadings(
  returns: SalesReturns,
  cases: readonly ReturnCase[],
  page: ReturnPageSources,
): ReturnPartReading[] {
  return cases
    .map((returned) => readingOf(returns, returned, page))
    .toSorted(byReturnOrder);
}

function readingOf(
  returns: SalesReturns,
  returned: ReturnCase,
  page: ReturnPageSources,
): ReturnPartReading {
  const { part, decision } = returned;
  const flags = returns.flagsOf(returned);
  const undecided = flags.includes('undecided-return');
  const blockedBy = undecided ? blockOf(returns, returned, page) : null;
  const invoice = invoiceOfCase(returned);
  const source = sourceOfCase(returned);
  return {
    reference: part?.reference ?? decision!.partReference,
    inNosa: part !== null,
    number: part?.number ?? null,
    date: part?.date ?? null,
    amount: part?.amount ?? null,
    invoice:
      invoice === null
        ? null
        : {
            reference: invoice,
            number: part?.invoice?.number ?? page.invoiceNumberOf(invoice),
          },
    proforma:
      source?.document === 'proforma'
        ? {
            reference: source.reference,
            number: part?.proforma?.number ?? page.documents.numberOf(source),
          }
        : (part?.proforma ?? null),
    detailCode: decision?.detailCode ?? part?.customer?.detailCode ?? null,
    status: statusOf(decision, undecided),
    flags,
    blockedBy,
    proposal:
      undecided && blockedBy === null
        ? proposalOf(returns, returned, page)
        : null,
    decision: decision === null ? null : decisionReading(decision, page),
  };
}

function statusOf(
  decision: ReturnDecisionView | null,
  undecided: boolean,
): ReturnStatus {
  if (decision !== null) return 'decided';
  return undecided ? 'undecided' : 'before-start';
}

/**
 * Why the part can't be decided now, in the order its decision would refuse:
 * no account to decide it on, its invoice not converted or without terms, its
 * document (or the return itself) held to another customer, an undecided
 * bounced cheque.
 */
function blockOf(
  returns: SalesReturns,
  returned: ReturnCase,
  { documents, records, withTerms, bounceOf }: ReturnPageSources,
): ReturnBlock | null {
  const detailCode = returned.part?.customer?.detailCode;
  if (detailCode === undefined) return 'no-detail-code';
  const source = sourceOfCase(returned)!;
  const invoice = invoiceOfCase(returned)!;
  if (source.document === 'invoice') {
    if (!withTerms.has(invoice)) return 'invoice-without-terms';
  } else {
    const record = records.find((each) => each.reference === source.reference);
    const converted =
      (record?.status === 'approved' || record?.status === 'closed') &&
      record.activeConversions.some(
        (each) => each.invoiceReference === invoice,
      );
    if (!converted) return 'invoice-not-converted';
  }
  const { ofDocument, ofInvoice } = returns.settlementsOf(returned);
  if (
    returned.decidedElsewhere ||
    documents.customerOf(source) !== detailCode ||
    ofDocument.some((each) => each.accountDetailCode !== detailCode)
  ) {
    return 'customer-mismatch';
  }
  return bouncedChequeFlags(ofInvoice, bounceOf).includes('bounced-cheque')
    ? 'bounced-cheque'
    : null;
}

function proposalOf(
  returns: SalesReturns,
  returned: ReturnCase,
  page: ReturnPageSources,
): ReturnProposalReading {
  const part = returned.part!;
  const invoice = part.invoice!;
  const { reduction, credit, rows } = proposeReturn(
    part.amount,
    returns.owingOf(returned),
  );
  const record = recordOf(part.proforma?.reference ?? null, page);
  return {
    reduction,
    credit,
    mayForecast: record?.status === 'approved',
    proformaVersion: record?.version ?? null,
    rows: rows.map(({ obligation, amount }) => ({
      obligationId: obligation.id,
      title:
        part.proforma === null
          ? invoiceObligationTitle(obligation.title, invoice)
          : obligationTitle(obligation.title, invoice.number),
      dueDate: obligation.dueDate,
      stillOwed: obligation.stillOwed,
      amount,
    })),
  };
}

function decisionReading(
  decision: ReturnDecisionView,
  page: ReturnPageSources,
): ReturnDecisionReading {
  return {
    id: decision.id,
    reduction: decision.reduction,
    credit: decision.credit,
    forecast: decision.forecast,
    by: decision.by.name,
    at: decision.at,
    proformaVersion:
      recordOf(decision.proformaReference, page)?.version ?? null,
  };
}

function recordOf(proforma: string | null, { records }: ReturnPageSources) {
  return records.find((each) => each.reference === proforma) ?? null;
}

function byReturnOrder(
  left: ReturnPartReading,
  right: ReturnPartReading,
): number {
  if (left.date === null || right.date === null) {
    return (
      Number(left.date === null) - Number(right.date === null) ||
      numeric(left.reference, right.reference)
    );
  }
  return (
    newestFirst(left.date, right.date) ||
    numeric(left.number ?? '', right.number ?? '') ||
    numeric(left.invoice?.number ?? '', right.invoice?.number ?? '')
  );
}

function newestFirst(left: CalendarDate, right: CalendarDate): number {
  if (left.isAfter(right)) return -1;
  return left.isBefore(right) ? 1 : 0;
}

function numeric(left: string, right: string): number {
  return left.localeCompare(right, 'en', { numeric: true });
}
