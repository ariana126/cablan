import { ReturnDocumentView, ReturnPartView, SalesReturnRefView } from '../../api/model';

/** A sales document as a return names it: Nosa's opaque key, its number `null` once Nosa lost it. */
export interface AppReturnDocument {
  readonly reference: string;
  /** An identifier: kept in Latin digits. */
  readonly number: string | null;
}

/** The return behind a settlement or a history entry (finance area 7), and the invoice returned. */
export interface AppSalesReturnRef extends AppReturnDocument {
  readonly invoice: AppReturnDocument;
}

export type AppReturnStatus = 'undecided' | 'decided' | 'before-start';

/** What needs follow-up on a return, in the API's fixed order. */
export type AppReturnFlag = 'undecided-return' | 'return-mismatch' | 'return-before-start';

/** The flags of a return its invoice and its pro-forma carry too. */
export type AppDocumentReturnFlag = Exclude<AppReturnFlag, 'return-before-start'>;

/** Why an undecided return can't be decided now. */
export type AppReturnBlock =
  | 'invoice-not-converted'
  | 'invoice-without-terms'
  | 'bounced-cheque'
  | 'no-detail-code'
  | 'customer-mismatch';

/** One obligation of the returned invoice still owing, and what the server proposes to take off it. */
export interface AppReturnProposalRow {
  readonly obligationId: string;
  readonly title: string;
  /** ISO calendar date. */
  readonly dueDate: string;
  readonly stillOwed: number;
  readonly amount: number;
}

/** What deciding a return would do now; amounts in Rial. */
export interface AppReturnProposal {
  /** What the rows must add up to, however they are spread. */
  readonly reduction: number;
  /** The rest, to the customer's credit. */
  readonly credit: number;
  /** Its pro-forma is approved: the goods may go back into its forecast. */
  readonly mayForecast: boolean;
  /** `null` for an invoice without a pro-forma. */
  readonly proformaVersion: number | null;
  /** The latest due date first. */
  readonly rows: readonly AppReturnProposalRow[];
}

/** A decision in force; amounts in Rial. */
export interface AppReturnDecision {
  readonly id: string;
  readonly reduction: number;
  readonly credit: number;
  readonly forecast: { readonly amount: number; readonly date: string } | null;
  /** The user's name, as it stood then. */
  readonly by: string;
  /** ISO instant. */
  readonly at: string;
  readonly proformaVersion: number | null;
}

/**
 * A sales return, or the part of one that is of one invoice and one pro-forma — what is decided at
 * once (finance area 7). One Nosa no longer holds (`inNosa: false`) has no number, date or amount.
 */
export interface AppReturnPart {
  /** Nosa's key — opaque, never parsed. */
  readonly reference: string;
  readonly inNosa: boolean;
  /** An identifier: kept in Latin digits. */
  readonly number: string | null;
  /** ISO calendar date. */
  readonly date: string | null;
  readonly amount: number | null;
  /** `null` when the invoice returned can't be found. */
  readonly invoice: AppReturnDocument | null;
  /** `null` for goods no pro-forma stands behind. */
  readonly proforma: AppReturnDocument | null;
  /** The account it is decided on; `null` for a customer without a detail code. */
  readonly detailCode: string | null;
  readonly status: AppReturnStatus;
  readonly flags: readonly AppReturnFlag[];
  /** `null` when it can be decided, or isn't undecided. */
  readonly blockedBy: AppReturnBlock | null;
  /** `null` when blocked, or not undecided. */
  readonly proposal: AppReturnProposal | null;
  readonly decision: AppReturnDecision | null;
}

function toDocument(view: Partial<ReturnDocumentView>): AppReturnDocument {
  return { reference: view.reference ?? '', number: view.number ?? null };
}

export function toAppReturnPart(view: Partial<ReturnPartView>): AppReturnPart {
  const { proposal, decision } = view;
  return {
    reference: view.reference ?? '',
    inNosa: view.inNosa ?? true,
    number: view.number ?? null,
    date: view.date ?? null,
    amount: view.amount ?? null,
    invoice: view.invoice ? toDocument(view.invoice) : null,
    proforma: view.proforma ? toDocument(view.proforma) : null,
    detailCode: view.detailCode ?? null,
    status: view.status ?? 'undecided',
    flags: view.flags ?? [],
    blockedBy: view.blockedBy ?? null,
    proposal: proposal
      ? {
          reduction: proposal.reduction ?? 0,
          credit: proposal.credit ?? 0,
          mayForecast: proposal.mayForecast ?? false,
          proformaVersion: proposal.proformaVersion ?? null,
          rows: (proposal.rows ?? []).map((row) => ({
            obligationId: row.obligationId ?? '',
            title: row.title ?? '',
            dueDate: row.dueDate ?? '',
            stillOwed: row.stillOwed ?? 0,
            amount: row.amount ?? 0,
          })),
        }
      : null,
    decision: decision
      ? {
          id: decision.id ?? '',
          reduction: decision.reduction ?? 0,
          credit: decision.credit ?? 0,
          forecast: decision.forecast
            ? { amount: decision.forecast.amount ?? 0, date: decision.forecast.date ?? '' }
            : null,
          by: decision.by ?? '',
          at: decision.at ?? '',
          proformaVersion: decision.proformaVersion ?? null,
        }
      : null,
  };
}

export function toAppSalesReturnRef(
  view: Partial<SalesReturnRefView> | null | undefined,
): AppSalesReturnRef | null {
  return view ? { ...toDocument(view), invoice: toDocument(view.invoice ?? {}) } : null;
}
