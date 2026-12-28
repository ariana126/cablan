import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { FinanceService } from '../../api/finance/finance.service';
import {
  ConversionProposalView,
  DeliveryView,
  EndingView,
  LinkCandidateView,
  LinkView,
  ObligationSettlementView,
  InvoiceRefView,
  ObligationView,
  ProformaInvoiceView,
  ProformaLineView,
  ProformaDetailView,
  ProformaMoveView,
  ProformaRefView,
  ProformaView,
  SettlementTermView,
  SettlementTermsView,
  TermsProposalView,
} from '../../api/model';
import { AppReceiptRef, toAppReceiptRef } from './receipt-ref';
import {
  AppDocumentReturnFlag,
  AppReturnPart,
  AppSalesReturnRef,
  toAppReturnPart,
  toAppSalesReturnRef,
} from './return-part';

/** A pro-forma's commercial status (finance area 1): awaiting while nobody has acted on it. */
export type AppProformaStatus = 'awaiting' | 'approved' | 'void' | 'closed';

/**
 * What needs follow-up as of today in Tehran, in the API's order; the expiry two only while open,
 * the two settlement ones (finance area 2) only while approved, and never both of those; the two
 * invoice ones (finance area 3) in any status, and (area 4) settlements from an account other than
 * its customer's now in any status; (area 5) an allocation from a bounced cheque, undecided or
 * awaiting collection, in any status; (area 7) a return of one of its invoices, undecided or decided
 * and no longer matching Nosa, in any status.
 */
export type AppProformaFlag =
  | 'expires-soon'
  | 'expired'
  | 'no-validity-date'
  | 'no-detail-code'
  | 'incomplete-terms'
  | 'obligations-mismatch'
  | 'invoice-to-convert'
  | 'invoice-mismatch'
  | 'customer-mismatch'
  | 'bounced-cheque'
  | 'bounced-cheque-awaiting'
  | AppDocumentReturnFlag;

/** A status move, in the API's order. */
export type AppProformaMoveKind = 'approve' | 'step-back' | 'void' | 'close' | 'reopen';

/**
 * What a history entry records: a status move, a save of its terms or deliveries (area 2), or an
 * invoice's conversion or its undo (area 3), or a return's decision that put goods back into its
 * forecast or that decision's undo (area 7), or a link to an old pro-forma made or removed (area
 * 7b), the status unchanged.
 */
export type AppProformaHistoryKind =
  | AppProformaMoveKind
  | 'register-terms'
  | 'change-terms'
  | 'register-deliveries'
  | 'change-deliveries'
  | 'convert-invoice'
  | 'undo-conversion'
  | 'decide-return'
  | 'undo-return'
  | 'link-replacement'
  | 'link-add-on'
  | 'remove-link';

/**
 * An invoice as finance names it (area 3): by Nosa's opaque key, with its number read live —
 * `null` once Nosa no longer holds it (or, for an invoice of the pro-forma, no longer links it).
 */
export interface AppInvoiceRef {
  readonly reference: string;
  /** An identifier: kept in Latin digits. */
  readonly number: string | null;
}

/** Another pro-forma as finance names it (area 7b): `number` is `null` once Nosa no longer holds it. */
export interface AppProformaRef {
  readonly reference: string;
  /** An identifier: kept in Latin digits. */
  readonly number: string | null;
}

/** What a new pro-forma is to an old one (area 7b): it takes its place, or adds goods to it. */
export type AppLinkKind = 'replacement' | 'add-on';

/** What must be done before a pro-forma can be voided or closed (area 7b), in the API's order. */
export type AppEndingBlocker =
  | 'converted-invoices'
  | 'unconverted-invoice'
  | 'other-account'
  | 'bounced-cheque'
  | 'no-detail-code';

/** What an ending does to one prepayment, in Rial. */
export interface AppEndingRow {
  readonly obligationId: string;
  readonly title: string;
  /** No longer owed; 0 for a void. */
  readonly released: number;
  readonly toCredit: number;
}

/** What voiding or closing a pro-forma would do now (area 7b); 0 and no rows while blocked. */
export interface AppEnding {
  readonly blockedBy: AppEndingBlocker | null;
  readonly released: number;
  readonly toCredit: number;
  readonly rows: readonly AppEndingRow[];
}

/** The amounts of an ending the user was shown: a write that ends a pro-forma sends them back. */
export type AppEndingSeen = Pick<AppEnding, 'toCredit' | 'released'>;

/** A link in force (area 7b), seen from either side: `reference` and `status` are the other one's. */
export interface AppProformaLink extends AppProformaRef {
  readonly kind: AppLinkKind;
  readonly status: AppProformaStatus;
  /** The new pro-forma's reference: its record holds the link, so a removal is sent to it. */
  readonly holder: string;
  /** The holder's version, a removal's `expectedVersion`. */
  readonly holderVersion: number;
  /** `null` for an add-on given none. */
  readonly reason: string | null;
  readonly by: string;
  /** ISO instant. */
  readonly at: string;
}

/** One pro-forma of the same customer a new one may be linked to, and why it may not. */
export interface AppLinkCandidate {
  readonly reference: string;
  readonly number: string;
  /** ISO calendar date. */
  readonly date: string;
  readonly finalAmount: number;
  readonly status: AppProformaStatus;
  readonly replacement: {
    /** How a replacement ends it; `null` when it is void or closed already. */
    readonly endsAs: 'void' | 'closed' | null;
    readonly ending: AppEnding | null;
    readonly refusal: 'already-replaced' | 'circular' | null;
  };
  readonly addOn: { readonly refusal: 'void' | 'circular' | null };
}

/** A link as it is sent: what was seen of both sides, and a replacement's amounts. */
export interface AppLinkInput {
  readonly kind: AppLinkKind;
  readonly targetReference: string;
  readonly expectedVersion: number;
  readonly expectedTargetStatus: AppProformaStatus;
  readonly expectedToCredit?: number;
  readonly expectedReleased?: number;
  readonly reason?: string;
}

/** An agreed way of paying, in the order the page lists them. */
export type AppPaymentMethod = 'cash' | 'cheque' | 'credit' | 'goods';

/** A fixed Rial amount, a whole percentage of the final amount, or «الباقی» — what is left. */
export type AppAmountKind = 'fixed' | 'percentage' | 'remainder';

/** When a term falls due: a fixed date, or N days after the approval, a delivery or its invoice. */
export type AppDueBasis = 'date' | 'after-approval' | 'after-delivery' | 'after-invoice';

/** The moves that ask for a reason — every one but an approval. */
export type AppProformaReasonMove = Exclude<AppProformaMoveKind, 'approve'>;

/** One line of a pro-forma as Nosa holds it; an adjustment is an addition with no goods. */
export interface AppProformaLine {
  kind: 'goods' | 'adjustment';
  goodsCode: string | null;
  title: string;
  /** A decimal as a string, so that it is never rounded. */
  quantity: string | null;
  unit: string | null;
  unitPrice: number | null;
  discount: number;
  tax: number;
  fare: number;
  amount: number;
}

export interface AppProformaLines {
  items: readonly AppProformaLine[];
  total: number;
}

/** One pro-forma's customer: both halves `null` when its key matches no detail account in Nosa. */
export interface AppProformaCustomer {
  readonly detailCode: string | null;
  readonly name: string | null;
}

/** A series-20 pro-forma as Nosa holds it, read live (finance area 0, ADR 0012), with its status. */
export interface AppProforma {
  /** The source's key — opaque, never parsed. */
  readonly reference: string;
  /** An identifier: kept in Latin digits. */
  readonly number: string;
  /** ISO calendar date, `YYYY-MM-DD`. */
  readonly date: string;
  /** ISO calendar date, or `null` when Nosa records no validity. */
  readonly validUntil: string | null;
  readonly customer: AppProformaCustomer;
  /** As Nosa stores it (Rial). */
  readonly finalAmount: number;
  readonly status: AppProformaStatus;
  /** ISO calendar date; kept while void or closed after an approval, cleared by a step back. */
  readonly approvalDate: string | null;
  readonly flags: readonly AppProformaFlag[];
  /** The invoices its page lists, converted ones included; 0 for none. */
  readonly invoiceCount: number;
}

/** One move of a pro-forma's history. */
export interface AppProformaMove {
  readonly move: AppProformaHistoryKind;
  readonly fromStatus: AppProformaStatus;
  readonly toStatus: AppProformaStatus;
  /** The user's name, as it stood then. */
  readonly by: string;
  /** ISO instant. */
  readonly at: string;
  /** Every move's but an approval's; a terms or deliveries save's once approved. */
  readonly reason: string | null;
  /** An approval's only: ISO calendar date. */
  readonly approvalDate: string | null;
  /** A conversion's or an undo's (area 3): the invoice. */
  readonly invoice: AppInvoiceRef | null;
  /** A return decision's or its undo's (area 7). */
  readonly salesReturn: AppSalesReturnRef | null;
  /** The other pro-forma of a link made or removed, or whose replacement made this void or close (area 7b). */
  readonly linkedProforma: AppProformaRef | null;
}

/** One term as the user entered it, with what the server computed for it against today's amount. */
export interface AppSettlementTerm {
  /** Computed: «پیش‌پرداخت» (numbered when several), else «قسط n» in order — Latin digits. */
  readonly title: string;
  readonly prepayment: boolean;
  readonly amountKind: AppAmountKind;
  /** Rials for a fixed amount, the whole percentage for a percentage, `null` for the remainder. */
  readonly amount: number | null;
  /** In Rial; a remainder may be ≤ 0 once Nosa's amount fell. */
  readonly resolvedAmount: number;
  readonly methods: readonly AppPaymentMethod[];
  readonly dueBasis: AppDueBasis;
  /** A fixed date's: ISO calendar date. */
  readonly dueDate: string | null;
  /** Every other basis's: days after it. */
  readonly dueDays: number | null;
  /** The two delivery bases': the delivery's number. */
  readonly deliveryNumber: number | null;
  /** When it falls due, ISO; `null` while that cannot be computed. */
  readonly dueOn: string | null;
}

/** The pro-forma's terms, in the user's order, against Nosa's final amount now. */
export interface AppSettlementTerms {
  readonly terms: readonly AppSettlementTerm[];
  readonly total: number;
  readonly finalAmount: number;
  readonly complete: boolean;
}

/** One delivery of the schedule: its number never shifts; `date` is `null` while «نامشخص». */
export interface AppDelivery {
  readonly number: number;
  readonly date: string | null;
  readonly note: string | null;
}

/**
 * What settles a firm obligation (finance area 4): a receipt allocated to it, the customer's credit
 * spent on it, or (area 7) a return of its invoice — from the account named by its detail code.
 */
export interface AppObligationSettlement {
  readonly id: string;
  readonly kind: 'allocation' | 'credit-spend' | 'return';
  readonly amount: number;
  readonly accountDetailCode: string;
  /** An allocation's receipt; `null` for the others. */
  readonly receipt: AppReceiptRef | null;
  /** A return's, in Latin digits; `null` for the others, or once Nosa no longer holds it. */
  readonly returnNumber: string | null;
}

/** Money the company counts on: firm from a prepayment term, forecast from the others. */
export interface AppObligation {
  /** Its identity, given when it was made (area 3: what a conversion's shrink names). */
  readonly id: string;
  readonly termTitle: string;
  readonly kind: 'firm' | 'forecast';
  readonly amount: number;
  /** ISO calendar date. */
  readonly dueDate: string;
  readonly methods: readonly AppPaymentMethod[];
  readonly state: 'active' | 'out';
  /** What took it out of the totals; `null` while active. */
  readonly outReason:
    | 'terms-changed'
    | 'delivery-date-changed'
    | 'stepped-back'
    | 'voided'
    | 'closed'
    | 'converted'
    | 'conversion-undone'
    | 'return-undone'
    | null;
  readonly outAt: string | null;
  /** The invoice a firm obligation came from (area 3). */
  readonly invoice: AppInvoiceRef | null;
  /** The invoice whose conversion took it out — set when `outReason` is `converted`. */
  readonly outInvoice: AppInvoiceRef | null;
  /** Area 4, in Rial: active allocations and credit spends from every account; `null` for a forecast. */
  readonly settled: number | null;
  /** Area 7b, in Rial: what a close released of it, no longer owed; `null` for a forecast. */
  readonly released: number | null;
  /** Area 4, in Rial: amount − settled − released; `null` for a forecast. */
  readonly stillOwed: number | null;
  /** Area 4: its active settlements, oldest first; `[]` for a forecast. */
  readonly settlements: readonly AppObligationSettlement[];
}

/**
 * One invoice of the pro-forma (area 3): every one Nosa links to it now, plus any of an active
 * conversion Nosa no longer links (`linked: false`, its number, date and amounts then `null`).
 */
export interface AppProformaInvoice extends AppInvoiceRef {
  /** ISO calendar date. */
  readonly date: string | null;
  /** In Rial: its lines from this pro-forma. */
  readonly amountForProforma: number | null;
  /** In Rial: every line. */
  readonly totalAmount: number | null;
  readonly linked: boolean;
  readonly status: 'converted' | 'not-converted';
  /** Every condition of a conversion holds now. */
  readonly canConvert: boolean;
  /** Converted, and the pro-forma approved. */
  readonly canUndo: boolean;
  /** Area 7: what was returned of it on this pro-forma. */
  readonly returns: readonly AppReturnPart[];
}

/** A firm obligation the conversion proposes, one per instalment (or one for the whole). */
export interface AppProposedFirm {
  readonly termPosition: number;
  readonly termTitle: string;
  readonly amount: number;
  /** ISO calendar date. */
  readonly dueDate: string;
  readonly methods: readonly AppPaymentMethod[];
}

/** One active forecast and how much the conversion proposes to take off it. */
export interface AppProposedShrink {
  readonly obligationId: string;
  readonly termTitle: string;
  readonly currentAmount: number;
  readonly shrink: number;
  readonly remainingAmount: number;
  /** ISO calendar date. */
  readonly remainderDueDate: string;
}

/** What converting an invoice would do now (design §5.2), and the version it was computed at. */
export interface AppConversionProposal {
  readonly invoice: {
    readonly reference: string;
    readonly number: string;
    readonly date: string;
    readonly amountForProforma: number;
    readonly totalAmount: number;
  };
  readonly prepaymentShare: number;
  /** The prepayment share left before this invoice. */
  readonly prepaymentShareLeft: number;
  /** The invoice's amount for the pro-forma less its prepayment share. */
  readonly convertible: number;
  readonly firm: readonly AppProposedFirm[];
  /** Every active forecast, in term order, a shrink of 0 included. */
  readonly shrinks: readonly AppProposedShrink[];
  readonly shrinkTotal: number;
  readonly surplus: number;
  readonly version: number;
}

/** A conversion as it is sent; `reason` left out when none is given. */
export interface AppConversionInput {
  readonly expectedVersion: number;
  readonly expectedInvoiceAmount: number;
  readonly reason?: string;
  readonly firm: readonly {
    readonly termPosition: number;
    readonly amount: number;
    readonly dueDate: string;
  }[];
  readonly shrinks: readonly {
    readonly obligationId: string;
    readonly shrink: number;
    readonly remainderDueDate: string;
  }[];
}

/**
 * One pro-forma's page: the list's facts, the moves its status allows now, its history newest
 * first, and (area 2) its terms, deliveries and obligations, the record's version every write
 * sends back, and the payment text Nosa holds for it.
 */
export interface AppProformaDetail extends AppProforma {
  readonly allowedMoves: readonly AppProformaMoveKind[];
  readonly history: readonly AppProformaMove[];
  readonly version: number;
  readonly nosaPaymentMethod: string | null;
  readonly nosaDescription: string | null;
  /** `null` while no terms were ever saved. */
  readonly settlementTerms: AppSettlementTerms | null;
  /** Sorted by number. */
  readonly deliveries: readonly AppDelivery[];
  /** Active first, then out. */
  readonly obligations: readonly AppObligation[];
  /** Area 3: by date, then number, the unlinked last. */
  readonly invoices: readonly AppProformaInvoice[];
  /** Area 7b: what each ending would do now; `null` when its status doesn't allow it. */
  readonly endings: { readonly void: AppEnding | null; readonly close: AppEnding | null };
  /** Area 7b: its own link in force, to an old pro-forma. */
  readonly link: AppProformaLink | null;
  /** Area 7b: the links that point at it — its replacement, then its add-ons by number. */
  readonly linkedFrom: readonly AppProformaLink[];
  readonly canLink: boolean;
  /** Area 7b: an add-on's without terms of its own, from its original's. */
  readonly termsProposal: AppTermsProposal | null;
}

/** One term as a save sends it; fields its basis or kind doesn't use are `null`. */
export interface AppSettlementTermInput {
  readonly prepayment: boolean;
  readonly amountKind: AppAmountKind;
  readonly amount: number | null;
  readonly methods: readonly AppPaymentMethod[];
  readonly dueBasis: AppDueBasis;
  readonly dueDate: string | null;
  readonly dueDays: number | null;
  readonly deliveryNumber: number | null;
}

/** An original's terms offered to its add-on: a term to be saved, what the user must fill `null`. */
export interface AppTermsProposal {
  /** The original's number. */
  readonly fromNumber: string;
  readonly terms: readonly AppSettlementTermInput[];
}

function toAppProforma(view: Partial<ProformaView>): AppProforma {
  return {
    reference: view.reference ?? '',
    number: view.number ?? '',
    date: view.date ?? '',
    validUntil: view.validUntil ?? null,
    customer: {
      detailCode: view.customer?.detailCode ?? null,
      name: view.customer?.name ?? null,
    },
    finalAmount: view.finalAmount ?? 0,
    status: view.status ?? 'awaiting',
    approvalDate: view.approvalDate ?? null,
    flags: view.flags ?? [],
    invoiceCount: view.invoiceCount ?? 0,
  };
}

function toAppMove(view: Partial<ProformaMoveView>): AppProformaMove {
  return {
    move: view.move ?? 'approve',
    fromStatus: view.fromStatus ?? 'awaiting',
    toStatus: view.toStatus ?? 'awaiting',
    by: view.by ?? '',
    at: view.at ?? '',
    reason: view.reason ?? null,
    approvalDate: view.approvalDate ?? null,
    invoice: toAppInvoiceRef(view.invoice),
    salesReturn: toAppSalesReturnRef(view.salesReturn),
    linkedProforma: toAppProformaRef(view.linkedProforma),
  };
}

/** Shared with the customer accounts' history (area 7b), which names a pro-forma the same way. */
export function toAppProformaRef(
  view: Partial<ProformaRefView> | null | undefined,
): AppProformaRef | null {
  return view ? { reference: view.reference ?? '', number: view.number ?? null } : null;
}

function toAppEnding(view: Partial<EndingView> | null | undefined): AppEnding | null {
  if (!view) {
    return null;
  }
  return {
    blockedBy: view.blockedBy ?? null,
    released: view.released ?? 0,
    toCredit: view.toCredit ?? 0,
    rows: (view.rows ?? []).map((row) => ({
      obligationId: row.obligationId ?? '',
      title: row.title ?? '',
      released: row.released ?? 0,
      toCredit: row.toCredit ?? 0,
    })),
  };
}

function toAppLink(view: Partial<LinkView>): AppProformaLink {
  return {
    kind: view.kind ?? 'replacement',
    reference: view.reference ?? '',
    number: view.number ?? null,
    status: view.status ?? 'awaiting',
    holder: view.holder ?? '',
    holderVersion: view.holderVersion ?? 0,
    reason: view.reason ?? null,
    by: view.by ?? '',
    at: view.at ?? '',
  };
}

function toAppCandidate(view: Partial<LinkCandidateView>): AppLinkCandidate {
  return {
    reference: view.reference ?? '',
    number: view.number ?? '',
    date: view.date ?? '',
    finalAmount: view.finalAmount ?? 0,
    status: view.status ?? 'awaiting',
    replacement: {
      endsAs: view.replacement?.endsAs ?? null,
      ending: toAppEnding(view.replacement?.ending),
      refusal: view.replacement?.refusal ?? null,
    },
    addOn: { refusal: view.addOn?.refusal ?? null },
  };
}

function toAppTermsProposal(
  view: Partial<TermsProposalView> | null | undefined,
): AppTermsProposal | null {
  if (!view) {
    return null;
  }
  return {
    fromNumber: view.fromNumber ?? '',
    terms: (view.terms ?? []).map((term) => ({
      prepayment: term.prepayment ?? false,
      amountKind: term.amountKind ?? 'fixed',
      amount: term.amount ?? null,
      methods: term.methods ?? [],
      dueBasis: term.dueBasis ?? 'date',
      dueDate: term.dueDate ?? null,
      dueDays: term.dueDays ?? null,
      deliveryNumber: term.deliveryNumber ?? null,
    })),
  };
}

function toAppInvoiceRef(view: Partial<InvoiceRefView> | null | undefined): AppInvoiceRef | null {
  return view ? { reference: view.reference ?? '', number: view.number ?? null } : null;
}

function toAppInvoice(view: Partial<ProformaInvoiceView>): AppProformaInvoice {
  return {
    reference: view.reference ?? '',
    number: view.number ?? null,
    date: view.date ?? null,
    amountForProforma: view.amountForProforma ?? null,
    totalAmount: view.totalAmount ?? null,
    linked: view.linked ?? false,
    status: view.status ?? 'not-converted',
    canConvert: view.canConvert ?? false,
    canUndo: view.canUndo ?? false,
    returns: (view.returns ?? []).map((part) => toAppReturnPart(part)),
  };
}

function toAppProposal(view: Partial<ConversionProposalView>): AppConversionProposal {
  return {
    invoice: {
      reference: view.invoice?.reference ?? '',
      number: view.invoice?.number ?? '',
      date: view.invoice?.date ?? '',
      amountForProforma: view.invoice?.amountForProforma ?? 0,
      totalAmount: view.invoice?.totalAmount ?? 0,
    },
    prepaymentShare: view.prepaymentShare ?? 0,
    prepaymentShareLeft: view.prepaymentShareLeft ?? 0,
    convertible: view.convertible ?? 0,
    firm: (view.firm ?? []).map((firm) => ({
      termPosition: firm.termPosition ?? 0,
      termTitle: firm.termTitle ?? '',
      amount: firm.amount ?? 0,
      dueDate: firm.dueDate ?? '',
      methods: firm.methods ?? [],
    })),
    shrinks: (view.shrinks ?? []).map((shrink) => ({
      obligationId: shrink.obligationId ?? '',
      termTitle: shrink.termTitle ?? '',
      currentAmount: shrink.currentAmount ?? 0,
      shrink: shrink.shrink ?? 0,
      remainingAmount: shrink.remainingAmount ?? 0,
      remainderDueDate: shrink.remainderDueDate ?? '',
    })),
    shrinkTotal: view.shrinkTotal ?? 0,
    surplus: view.surplus ?? 0,
    version: view.version ?? 0,
  };
}

function toAppTerm(view: Partial<SettlementTermView>): AppSettlementTerm {
  return {
    title: view.title ?? '',
    prepayment: view.prepayment ?? false,
    amountKind: view.amountKind ?? 'fixed',
    amount: view.amount ?? null,
    resolvedAmount: view.resolvedAmount ?? 0,
    methods: view.methods ?? [],
    dueBasis: view.dueBasis ?? 'date',
    dueDate: view.dueDate ?? null,
    dueDays: view.dueDays ?? null,
    deliveryNumber: view.deliveryNumber ?? null,
    dueOn: view.dueOn ?? null,
  };
}

function toAppTerms(
  view: Partial<SettlementTermsView> | null | undefined,
): AppSettlementTerms | null {
  if (!view) {
    return null;
  }
  return {
    terms: (view.terms ?? []).map((term) => toAppTerm(term)),
    total: view.total ?? 0,
    finalAmount: view.finalAmount ?? 0,
    complete: view.complete ?? false,
  };
}

function toAppDelivery(view: Partial<DeliveryView>): AppDelivery {
  return { number: view.number ?? 0, date: view.date ?? null, note: view.note ?? null };
}

function toAppObligation(view: Partial<ObligationView>): AppObligation {
  return {
    id: view.id ?? '',
    termTitle: view.termTitle ?? '',
    kind: view.kind ?? 'forecast',
    amount: view.amount ?? 0,
    dueDate: view.dueDate ?? '',
    methods: view.methods ?? [],
    state: view.state ?? 'active',
    outReason: view.outReason ?? null,
    outAt: view.outAt ?? null,
    invoice: toAppInvoiceRef(view.invoice),
    outInvoice: toAppInvoiceRef(view.outInvoice),
    settled: view.settled ?? null,
    released: view.released ?? null,
    stillOwed: view.stillOwed ?? null,
    settlements: (view.settlements ?? []).map((settlement) =>
      toAppObligationSettlement(settlement),
    ),
  };
}

/** Shared with an invoice's obligations (area 3b), settled the same way. */
export function toAppObligationSettlement(
  view: Partial<ObligationSettlementView>,
): AppObligationSettlement {
  return {
    id: view.id ?? '',
    kind: view.kind ?? 'allocation',
    amount: view.amount ?? 0,
    accountDetailCode: view.accountDetailCode ?? '',
    receipt: toAppReceiptRef(view.receipt),
    returnNumber: view.returnNumber ?? null,
  };
}

function toAppDetail(view: Partial<ProformaDetailView>): AppProformaDetail {
  return {
    ...toAppProforma(view),
    allowedMoves: view.allowedMoves ?? [],
    history: (view.history ?? []).map((move) => toAppMove(move)),
    version: view.version ?? 0,
    nosaPaymentMethod: view.nosaPaymentMethod ?? null,
    nosaDescription: view.nosaDescription ?? null,
    settlementTerms: toAppTerms(view.settlementTerms),
    deliveries: (view.deliveries ?? []).map((delivery) => toAppDelivery(delivery)),
    obligations: (view.obligations ?? []).map((obligation) => toAppObligation(obligation)),
    invoices: (view.invoices ?? []).map((invoice) => toAppInvoice(invoice)),
    endings: { void: toAppEnding(view.endings?.void), close: toAppEnding(view.endings?.close) },
    link: view.link ? toAppLink(view.link) : null,
    linkedFrom: (view.linkedFrom ?? []).map((link) => toAppLink(link)),
    canLink: view.canLink ?? false,
    termsProposal: toAppTermsProposal(view.termsProposal),
  };
}

function toAppLine(view: Partial<ProformaLineView>): AppProformaLine {
  return {
    kind: view.kind ?? 'adjustment',
    goodsCode: view.goodsCode ?? null,
    title: view.title ?? '',
    quantity: view.quantity ?? null,
    unit: view.unit ?? null,
    unitPrice: view.unitPrice ?? null,
    discount: view.discount ?? 0,
    tax: view.tax ?? 0,
    fare: view.fare ?? 0,
    amount: view.amount ?? 0,
  };
}

/**
 * `/api/finance/proformas/**` — the System Admin's and the two sales roles'; 403 for anyone else,
 * 404 while finance is off, 503 `sales-data-unavailable` when Nosa cannot be read. A move answers
 * 204 and the caller reads the pro-forma again; its refusals are `features/finance/server-errors.ts`'.
 * A save of the terms or the deliveries (area 2) sends the `version` the page read, so a write
 * someone else made meanwhile is refused (409 `proforma-changed`) rather than overwritten.
 * Converting an invoice (area 3) also sends the invoice's amount the proposal was made from, so an
 * amount Nosa changed meanwhile is refused (409 `invoice-amount-changed`). A void, a close and a
 * replacement (area 7b) send back the amounts the user was shown, refused once they changed (409
 * `proforma-ending-changed`).
 */
@Injectable({ providedIn: 'root' })
export class ProformasGateway {
  private readonly api = inject(FinanceService);

  /** Newest first, as the API orders them, every status (the page filters). */
  list(): Observable<AppProforma[]> {
    return this.api
      .proformaControllerList()
      .pipe(map((view) => (view?.items ?? []).map((item) => toAppProforma(item))));
  }

  /** 404 `proforma-not-found` when the reference is not in the sales data now. */
  get(reference: string): Observable<AppProformaDetail> {
    return this.api.proformaControllerDetail(reference).pipe(map((view) => toAppDetail(view)));
  }

  /** Read from Nosa on their own, so that the page opens when they can't be read. */
  lines(reference: string): Observable<AppProformaLines> {
    return this.api.proformaControllerLines(reference).pipe(
      map((view) => ({
        items: (view.items ?? []).map((item) => toAppLine(item)),
        total: view.total ?? 0,
      })),
    );
  }

  /** `approvalDate` an ISO calendar date, not after today nor before the pro-forma's own date. */
  approve(
    reference: string,
    expectedStatus: AppProformaStatus,
    approvalDate: string,
  ): Observable<void> {
    return this.api.proformaControllerApprove(reference, { expectedStatus, approvalDate });
  }

  /** `seen` is what a void or a close was shown to do; no other move sends it. */
  moveWithReason(
    reference: string,
    move: AppProformaReasonMove,
    expectedStatus: AppProformaStatus,
    reason: string,
    seen: AppEndingSeen | null = null,
  ): Observable<void> {
    const body = { expectedStatus, reason };
    // Always numbers: the API refuses a `null`, and takes an absent amount as 0.
    const ending = {
      ...body,
      expectedToCredit: seen?.toCredit ?? 0,
      expectedReleased: seen?.released ?? 0,
    };
    switch (move) {
      case 'step-back':
        return this.api.proformaControllerStepBack(reference, body);
      case 'void':
        return this.api.proformaControllerVoiding(reference, ending);
      case 'close':
        return this.api.proformaControllerClosure(reference, ending);
      case 'reopen':
        return this.api.proformaControllerReopening(reference, body);
    }
  }

  /** The same customer's other pro-formas, newest first, with what linking to each would do. */
  linkCandidates(reference: string): Observable<AppLinkCandidate[]> {
    return this.api
      .proformaControllerLinkCandidates(reference)
      .pipe(map((view) => (view?.items ?? []).map((item) => toAppCandidate(item))));
  }

  /** `reference` is the new pro-forma's; a replacement also ends the old one, in the same write. */
  link(reference: string, link: AppLinkInput): Observable<void> {
    return this.api.proformaControllerLink(reference, { ...link });
  }

  /** `holder` as the link names it, whichever side's page asks; Nosa may no longer hold it. */
  removeLink(holder: string, expectedVersion: number, reason: string): Observable<void> {
    return this.api.proformaControllerRemoveLink(holder, { expectedVersion, reason });
  }

  /** At least one term; `reason` required (not blank) once approved, ignored while awaiting. */
  saveSettlementTerms(
    reference: string,
    expectedVersion: number,
    terms: readonly AppSettlementTermInput[],
    reason: string | null,
  ): Observable<void> {
    return this.api.proformaControllerSaveSettlementTerms(reference, {
      expectedVersion,
      reason,
      terms: terms.map((term) => ({ ...term, methods: [...term.methods] })),
    });
  }

  /** Every delivery of the schedule (`[]` for none); `reason` as for the terms. */
  saveDeliveries(
    reference: string,
    expectedVersion: number,
    deliveries: readonly AppDelivery[],
    reason: string | null,
  ): Observable<void> {
    return this.api.proformaControllerSaveDeliveries(reference, {
      expectedVersion,
      reason,
      deliveries: deliveries.map((delivery) => ({ ...delivery })),
    });
  }

  /** What converting the invoice would do now; refused like a conversion (no body checks). */
  conversionProposal(
    reference: string,
    invoiceReference: string,
  ): Observable<AppConversionProposal> {
    return this.api
      .proformaControllerConversionProposal(reference, invoiceReference)
      .pipe(map((view) => toAppProposal(view)));
  }

  /** Every firm row of the proposal and every shrink; `reason` only when given. */
  convertInvoice(
    reference: string,
    invoiceReference: string,
    input: AppConversionInput,
  ): Observable<void> {
    const { reason, ...rest } = input;
    return this.api.proformaControllerConvertInvoice(reference, invoiceReference, {
      ...rest,
      ...(reason === undefined ? {} : { reason }),
      firm: input.firm.map((firm) => ({ ...firm })),
      shrinks: input.shrinks.map((shrink) => ({ ...shrink })),
    });
  }

  /** The reason is required (not blank); Nosa's link to the invoice is not. */
  undoConversion(
    reference: string,
    invoiceReference: string,
    expectedVersion: number,
    reason: string,
  ): Observable<void> {
    return this.api.proformaControllerUndoConversion(reference, invoiceReference, {
      expectedVersion,
      reason,
    });
  }
}
