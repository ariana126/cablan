import { AggregateRoot, Identity } from '@framework/domain';

import { ConversionUndone } from './events/conversion-undone.event';
import {
  ForecastShrinkSnapshot,
  InvoiceConverted,
} from './events/invoice-converted.event';
import { ProformaApproved } from './events/proforma-approved.event';
import { ProformaClosed } from './events/proforma-closed.event';
import { ProformaDeliveriesChanged } from './events/proforma-deliveries-changed.event';
import { ProformaDeliveriesRegistered } from './events/proforma-deliveries-registered.event';
import { ProformaLinkRemoved } from './events/proforma-link-removed.event';
import { ProformaLinked } from './events/proforma-linked.event';
import { ProformaReopened } from './events/proforma-reopened.event';
import { ProformaSnapshot } from './events/proforma-snapshot';
import { ProformaStatusMoved } from './events/proforma-status-moved.event';
import { ProformaSteppedBack } from './events/proforma-stepped-back.event';
import { ProformaTermsChanged } from './events/proforma-terms-changed.event';
import { ProformaTermsRegistered } from './events/proforma-terms-registered.event';
import { ProformaVoided } from './events/proforma-voided.event';
import {
  DeliverySnapshot,
  SettlementTermSnapshot,
} from './events/settlement-snapshots';
import { ApprovalDateBeforeProforma } from './exceptions/approval-date-before-proforma.exception';
import { ApprovalDateInFuture } from './exceptions/approval-date-in-future.exception';
import { InvoiceAlreadyConverted } from './exceptions/invoice-already-converted.exception';
import { InvoiceAmountChanged } from './exceptions/invoice-amount-changed.exception';
import { InvoiceAmountZero } from './exceptions/invoice-amount-zero.exception';
import { InvoiceConversionNotFound } from './exceptions/invoice-conversion-not-found.exception';
import { InvoiceReturnDecided } from './exceptions/invoice-return-decided.exception';
import { ObligationSettled } from './exceptions/obligation-settled.exception';
import { ObligationsMismatch } from './exceptions/obligations-mismatch.exception';
import { ProformaAlreadyLinked } from './exceptions/proforma-already-linked.exception';
import { ProformaChanged } from './exceptions/proforma-changed.exception';
import { ProformaChequeBounced } from './exceptions/proforma-cheque-bounced.exception';
import { ProformaExpired } from './exceptions/proforma-expired.exception';
import { ProformaHasConvertedInvoices } from './exceptions/proforma-has-converted-invoices.exception';
import { ProformaHasUnconvertedInvoices } from './exceptions/proforma-has-unconverted-invoices.exception';
import { ProformaLinkNotFound } from './exceptions/proforma-link-not-found.exception';
import { ProformaMoveNotAllowed } from './exceptions/proforma-move-not-allowed.exception';
import { ProformaNotApproved } from './exceptions/proforma-not-approved.exception';
import { ProformaNotLinkable } from './exceptions/proforma-not-linkable.exception';
import { ProformaReplaced } from './exceptions/proforma-replaced.exception';
import { ProformaSettledFromAnotherAccount } from './exceptions/proforma-settled-from-another-account.exception';
import { ProformaStatusChanged } from './exceptions/proforma-status-changed.exception';
import { ProformaWithoutDetailCode } from './exceptions/proforma-without-detail-code.exception';
import { ReturnedForecastConverted } from './exceptions/returned-forecast-converted.exception';
import { SettlementNotEditable } from './exceptions/settlement-not-editable.exception';
import { SettlementTermsIncomplete } from './exceptions/settlement-terms-incomplete.exception';
import { SettlementTermsLockedByConversion } from './exceptions/settlement-terms-locked-by-conversion.exception';
import { CalendarDate } from './value/calendar-date.vo';
import {
  assessConversionRequest,
  ConversionProposal,
  ConversionRequest,
  proposeConversion,
} from './value/conversion-proposal';
import { DeliverySchedule } from './value/delivery-schedule';
import {
  ConversionShrink,
  InvoiceConversion,
} from './value/invoice-conversion';
import { LinkedInvoice } from './value/linked-invoice';
import {
  Obligation,
  ObligationKind,
  ObligationOutReason,
  obligationsInReadingOrder,
  returnedForecastTitle,
} from './value/obligation';
import {
  blockedEnding,
  EndingBlocker,
  EndingFacts,
  endingOf,
  NOTHING_FREED,
  ProformaEnding,
  releaseUnused,
} from './value/proforma-ending';
import {
  invoiceFlags,
  ProformaFlag,
  settlementFlags,
} from './value/proforma-flags';
import {
  LinkKind,
  ProformaLink,
  ProformaLinkView,
} from './value/proforma-link';
import { ProformaActor, ProformaMove } from './value/proforma-move';
import {
  PROFORMA_MOVE_NAMES,
  ProformaHistoryMove,
  ProformaMoveName,
  ProformaStatusName,
} from './value/proforma-status-name';
import { ProformaSummary } from './value/proforma-summary';
import { optionalReason, requiredReason } from './value/reason';
import { SettledObligations } from './value/settled-obligations';
import { SettlementTerm } from './value/settlement-term';
import {
  ResolvedSettlement,
  resolveSettlement,
  SettlementTerms,
  termDueOn,
} from './value/settlement-terms';
import { amountAsEntered } from './value/term-amounts';

/**
 * What a write happens against: the pro-forma as the sales data has it now,
 * who, when, and (area 4) what the customer accounts have settled of its
 * obligations now — read under the customer's lock by a write that takes
 * obligations out (design §5.8).
 */
export interface ProformaWriteContext {
  readonly proforma: ProformaSummary;
  readonly by: ProformaActor;
  /** The framework clock's now; "today" is its date in Tehran. */
  readonly at: Date;
  readonly settled: SettledObligations;
  /**
   * The references of the pro-forma's invoices with a return decision in
   * force on this pro-forma's part of them (area 7, design §5.6), read in the write's transaction: their
   * conversions can't be undone. `null` when not read — by every other
   * write; an undo of a conversion refuses to go on without it.
   */
  readonly invoicesWithDecidedReturns: ReadonlySet<string> | null;
}

/** Returned goods going back into forecast (area 7, design §5.3). */
export interface ReturnedToForecast {
  /** The return decision on the customer's account. */
  readonly decisionId: string;
  /** The return's number, for the forecast's title. */
  readonly returnNumber: string;
  /** In Rial, above 0. */
  readonly amount: bigint;
  readonly dueDate: CalendarDate;
}

/** What voiding and closing a pro-forma now would do; `null` for a move that is not to be offered. */
export interface ProformaEndings {
  readonly void: ProformaEnding | null;
  readonly close: ProformaEnding | null;
}

/** Where each move may start, and where it ends (`reopen`'s end is the status before). */
const MOVES_FROM: Readonly<Record<ProformaMoveName, ProformaStatusName[]>> = {
  approve: ['awaiting'],
  'step-back': ['approved'],
  void: ['awaiting', 'approved'],
  close: ['approved'],
  reopen: ['void', 'closed'],
};

type MovedEvent = new (
  ...args: ConstructorParameters<typeof ProformaApproved>
) => ProformaStatusMoved;

export interface ProformaStatusState {
  readonly reference: string;
  readonly status: ProformaStatusName;
  readonly approvalDate: CalendarDate | null;
  /** The status a void or closed pro-forma had before; `null` otherwise. */
  readonly statusBeforeClosing: ProformaStatusName | null;
  /** Oldest first. */
  readonly moves: readonly ProformaMove[];
  /** `null` while no terms were ever saved. */
  readonly terms: SettlementTerms | null;
  readonly deliveries: DeliverySchedule;
  /** In the order they were made. */
  readonly obligations: readonly Obligation[];
  /** In the order they were made, active and undone alike (area 3). */
  readonly conversions: readonly InvoiceConversion[];
  /** (Area 7b) in the order they were made, in force and removed alike; absent for none. */
  readonly links?: readonly ProformaLinkView[];
}

/**
 * A sales pro-forma's agreement in Cablan (area 1's status, design §5.1;
 * area 2's settlement, its design §5 and approach A), keyed by the sales
 * data's reference — it holds nothing else of the pro-forma (D4): its
 * status, approval date, settlement terms, delivery schedule, the
 * obligations derived from them, and its history. A pro-forma nobody has
 * acted on has no record and is `awaiting` (`untouched`); its first write
 * creates one.
 *
 * Every status move first checks the status the user saw (`expected`)
 * against the current one, then whether the move is allowed from it, then
 * its reason or approval date; a terms or deliveries save checks the
 * version the user saw, then that the status allows it, then its reason,
 * then what is saved — the orders the HTTP contracts pin. A refused write
 * changes nothing and records nothing. Each write appends one history
 * entry — so the record's version is its history's length — and records
 * one event; a move and the obligations it creates or takes out (§5.3)
 * change together.
 *
 * Obligations follow one rule wherever they are created: while approved
 * with terms complete against the final amount now, every term without an
 * active obligation gets one, dated from the approval date and the
 * schedule — approve, completing the terms, changing them, and reopening to
 * approved all come down to it.
 *
 * Area 3 converts the pro-forma's invoices into firm obligations (design
 * §5.2–§5.4, approach A): each conversion is kept in the record with the
 * firm obligations it made and the forecasts it shrank, so a conversion,
 * its undo and the version bump commit together. While one is active, the
 * pro-forma can't be voided or stepped back and its terms can't change
 * (§5.6); what a conversion consumed of a term's forecast is never derived
 * again.
 *
 * Area 7 puts returned goods back into forecast: a forecast that belongs to
 * a return decision on the customer's account, on top of the final amount.
 * It stands beside a term but is never that term's own, wherever obligations
 * are matched by term.
 *
 * Area 7b lets a paid pro-forma be voided or closed: `endingBy` works out
 * what that frees and releases, and why it may not happen now, and the
 * customer's account applies it (`CustomerAccount.freeProforma`) in the same
 * transaction. The record also holds the pro-forma's links to the old one it
 * replaces or adds to, one in force at a time.
 */
export class ProformaStatus extends AggregateRoot {
  private readonly movesSoFar: ProformaMove[];
  private readonly loadedMoves: number;
  private readonly obligationsSoFar: Obligation[];
  private readonly loadedObligations: number;
  private readonly conversionsSoFar: InvoiceConversion[];
  private readonly loadedConversions: number;
  private readonly linksSoFar: ProformaLink[];
  private readonly loadedLinks: number;

  private constructor(
    private currentStatus: ProformaStatusName,
    private currentApprovalDate: CalendarDate | null,
    private statusBefore: ProformaStatusName | null,
    reference: string,
    moves: readonly ProformaMove[],
    private terms: SettlementTerms | null,
    private schedule: DeliverySchedule,
    obligations: readonly Obligation[],
    conversions: readonly InvoiceConversion[],
    links: readonly ProformaLinkView[],
  ) {
    super(Identity.fromString(reference));
    this.movesSoFar = [...moves];
    this.loadedMoves = moves.length;
    this.obligationsSoFar = [...obligations];
    this.loadedObligations = obligations.length;
    this.conversionsSoFar = [...conversions];
    this.loadedConversions = conversions.length;
    this.linksSoFar = links.map((stored) =>
      ProformaLink.fromPersistence(stored),
    );
    this.loadedLinks = links.length;
  }

  static untouched(reference: string): ProformaStatus {
    return new ProformaStatus(
      'awaiting',
      null,
      null,
      reference,
      [],
      null,
      DeliverySchedule.none(),
      [],
      [],
      [],
    );
  }

  /**
   * A stored record, refused loudly (a plain `Error`, so a 500) when it
   * breaks what the moves guarantee: a void or closed one remembers the
   * status before it — `approved` for a closed one — and an approved one, or
   * a void or closed one that was approved, has its approval date; and its
   * obligations hold what every write leaves (`assertObligationsConsistent`),
   * and one link at most is in force.
   * Reopening must never have to guess.
   */
  static fromPersistence(state: ProformaStatusState): ProformaStatus {
    assertConsistent(state);
    const record = new ProformaStatus(
      state.status,
      state.approvalDate,
      state.statusBeforeClosing,
      state.reference,
      state.moves,
      state.terms,
      state.deliveries,
      state.obligations,
      state.conversions,
      state.links ?? [],
    );
    record.assertObligationsConsistent();
    if (record.linksSoFar.filter((link) => link.inForce()).length > 1) {
      throw new Error(
        `Pro-forma status record ${state.reference} has two links in force`,
      );
    }
    return record;
  }

  reference(): string {
    return this.id.asString();
  }

  status(): ProformaStatusName {
    return this.currentStatus;
  }

  approvalDate(): CalendarDate | null {
    return this.currentApprovalDate;
  }

  statusBeforeClosing(): ProformaStatusName | null {
    return this.statusBefore;
  }

  /** Oldest first. */
  moves(): readonly ProformaMove[] {
    return [...this.movesSoFar];
  }

  /**
   * The record's version: every write (a move, terms, deliveries) bumps it.
   * 0 while nobody has acted on the pro-forma.
   */
  version(): number {
    return this.movesSoFar.length;
  }

  /** `null` while no terms were ever saved. */
  settlementTerms(): SettlementTerms | null {
    return this.terms;
  }

  deliveries(): DeliverySchedule {
    return this.schedule;
  }

  /** In the order they were made, active and out alike. */
  obligations(): readonly Obligation[] {
    return [...this.obligationsSoFar];
  }

  /** In the order they were made, active and undone alike. */
  conversions(): readonly InvoiceConversion[] {
    return [...this.conversionsSoFar];
  }

  /** The conversions not undone, in the order they were made. */
  activeConversions(): readonly InvoiceConversion[] {
    return this.conversionsSoFar.filter((conversion) => conversion.isActive());
  }

  /** The conversions made since the record was loaded — what a save inserts. */
  conversionsSinceLoad(): readonly InvoiceConversion[] {
    return this.conversionsSoFar.slice(this.loadedConversions);
  }

  /** The loaded conversions a write since then undid — what a save updates. */
  conversionsUndoneSinceLoad(): readonly InvoiceConversion[] {
    return this.conversionsSoFar
      .slice(0, this.loadedConversions)
      .filter(
        (conversion) =>
          conversion.undo !== null &&
          conversion.undo.version > this.loadedMoves,
      );
  }

  /** (Area 7b) the link in force, `null` when there is none — a frozen copy. */
  link(): ProformaLinkView | null {
    return this.linkInForce()?.view() ?? null;
  }

  /** In the order they were made, in force and removed alike — frozen copies. */
  links(): readonly ProformaLinkView[] {
    return this.linksSoFar.map((link) => link.view());
  }

  /** The links made since the record was loaded — what a save inserts. */
  linksSinceLoad(): readonly ProformaLinkView[] {
    return this.links().slice(this.loadedLinks);
  }

  /** The loaded links a write since then removed — what a save updates. */
  linksRemovedSinceLoad(): readonly ProformaLinkView[] {
    return this.links()
      .slice(0, this.loadedLinks)
      .filter(
        ({ removal }) => removal !== null && removal.version > this.loadedMoves,
      );
  }

  /** The active conversions' surplus, 0 when none. */
  activeConversionSurplus(): bigint {
    return this.activeConversions().reduce(
      (total, conversion) => total + conversion.surplus,
      0n,
    );
  }

  /** Whether `invoice` passes every condition of a conversion now (design §5.1). */
  mayConvert(invoice: LinkedInvoice, proforma: ProformaSummary): boolean {
    return this.conversionRefusal(invoice, proforma) === null;
  }

  /** Whether `invoiceReference` has an active conversion here. */
  isConverted(invoiceReference: string): boolean {
    return this.conversionOf(invoiceReference) !== undefined;
  }

  /** The invoice a firm obligation came from; `null` for a term's own. */
  invoiceOf(obligation: Obligation): string | null {
    if (obligation.conversionId === null) return null;
    return (
      this.conversionsSoFar.find(
        (conversion) => conversion.id.asString() === obligation.conversionId,
      )?.invoiceReference ?? null
    );
  }

  /** The invoice whose conversion took a forecast out (`converted`); `null` otherwise. */
  outInvoiceOf(obligation: Obligation): string | null {
    if (obligation.outReason !== 'converted') return null;
    const id = obligation.id.asString();
    return (
      this.conversionsSoFar.find((conversion) =>
        conversion.shrinks.some((shrink) => shrink.forecastId === id),
      )?.invoiceReference ?? null
    );
  }

  /** The obligations as the contract reads them (`obligationsInReadingOrder`). */
  obligationsInReadingOrder(): Obligation[] {
    return obligationsInReadingOrder(
      this.obligationsSoFar,
      this.conversionsSoFar.map((conversion) => conversion.id.asString()),
    );
  }

  /** The terms against `finalAmount` now; `null` while there are none. */
  resolvedSettlement(finalAmount: bigint): ResolvedSettlement | null {
    return resolveSettlement(this.standing(), finalAmount);
  }

  /** The active obligations' total, 0 when none. */
  activeObligationsTotal(): bigint {
    return this.obligationsSoFar
      .filter((obligation) => obligation.isActive())
      .reduce((total, obligation) => total + obligation.amount, 0n);
  }

  /** Area 2's flags against the final amount the sales data reads now (design §5.4). */
  settlementFlags(finalAmount: bigint): ProformaFlag[] {
    return settlementFlags(this.standing(), finalAmount);
  }

  /** Area 3's flags against the invoices the sales data links to the pro-forma now (design §5.5). */
  invoiceFlags(linked: readonly LinkedInvoice[]): ProformaFlag[] {
    return invoiceFlags(linked, this.activeConversions());
  }

  /** The obligations derived since the record was loaded, in the order made — what a save inserts. */
  obligationsSinceLoad(): readonly Obligation[] {
    return this.obligationsSoFar.slice(this.loadedObligations);
  }

  /** The loaded obligations a write since then took out — what a save updates. */
  obligationsTakenOutSinceLoad(): readonly Obligation[] {
    return this.obligationsSoFar
      .slice(0, this.loadedObligations)
      .filter(
        (obligation) =>
          obligation.outVersion !== null &&
          obligation.outVersion > this.loadedMoves,
      );
  }

  /** How many moves the record had when it was loaded — 0 for an untouched one. */
  loadedMoveCount(): number {
    return this.loadedMoves;
  }

  /** The moves made since the record was loaded, oldest first — what a save appends. */
  movesSinceLoad(): readonly ProformaMove[] {
    return this.movesSoFar.slice(this.loadedMoves);
  }

  /**
   * The moves the current status allows, in the contract's order — never a
   * step back while a conversion is active (area 3) or an obligation has an
   * active settlement (area 4, `settled`), and (area 7b) never a void or a
   * close whose ending is blocked, nor a reopen while another pro-forma
   * `replaced` this one.
   */
  allowedMoves(
    settled: SettledObligations,
    endings: ProformaEndings,
    replaced: boolean,
  ): ProformaMoveName[] {
    const free: Readonly<Record<ProformaMoveName, () => boolean>> = {
      approve: () => true,
      'step-back': () =>
        !this.heldByConversions() &&
        settled.settledAmong(this.activeObligations()).length === 0,
      void: () => endings.void?.blockedBy === null,
      close: () => endings.close?.blockedBy === null,
      reopen: () => !replaced,
    };
    return PROFORMA_MOVE_NAMES.filter(
      (move) => this.mayStart(move) && free[move](),
    );
  }

  /** Whether the current status allows `move`, whatever else stands in its way. */
  mayStart(move: ProformaMoveName): boolean {
    return MOVES_FROM[move].includes(this.currentStatus);
  }

  /**
   * What voiding or closing the pro-forma now would do (area 7b, design
   * §5.1–§5.2), or the first thing in its way, in the contract's order. A
   * void frees everything that paid its obligations. A close releases what
   * no converted invoice used of the prepayments, and frees what had paid
   * that. Nothing, and never blocked, unless approved: one still awaiting
   * has no obligation, and the move itself refuses any other status.
   */
  endingBy(move: 'void' | 'close', facts: EndingFacts): ProformaEnding {
    if (this.currentStatus !== 'approved') return NOTHING_FREED;
    if (move === 'void' && this.heldByConversions()) {
      return blockedEnding('converted-invoices');
    }
    const unconverted = facts.linked.some(
      ({ reference, amountForProforma }) =>
        amountForProforma > 0n && !this.isConverted(reference),
    );
    if (unconverted) return blockedEnding('unconverted-invoice');
    const { settled, detailCode } = facts;
    if (settled.fromAccountOtherThan(detailCode)) {
      return blockedEnding('other-account');
    }
    const ending = endingOf(
      move === 'void'
        ? this.everyPayment(settled)
        : releaseUnused(this.prepaymentsStanding(settled), this.shareUsed()),
      settled,
    );
    const bounced = ending.freed.some(
      ({ settlement: { receiptReference } }) =>
        receiptReference !== null &&
        facts.bouncedReceipts.has(receiptReference),
    );
    if (bounced) return blockedEnding('bounced-cheque');
    if (ending.released > 0n && detailCode === null) {
      return blockedEnding('no-detail-code');
    }
    return ending;
  }

  /**
   * Approves on `approvalDate`, or today (in Tehran) when it is `null` —
   * never after today, never before the pro-forma's own date, and never
   * after its validity date (expired, design S9; it goes by the approval
   * date, not today). A missing validity date or detail code never blocks.
   */
  approve(
    expected: ProformaStatusName,
    approvalDate: CalendarDate | null,
    context: ProformaWriteContext,
  ): void {
    this.assertMayMove(expected, 'approve');
    const today = CalendarDate.inTehranOf(context.at);
    const day = approvalDate ?? today;
    const { proforma } = context;
    if (day.isAfter(today)) {
      throw new ApprovalDateInFuture(this.reference());
    }
    if (day.isBefore(proforma.date)) {
      throw new ApprovalDateBeforeProforma(this.reference());
    }
    if (proforma.validUntil !== null && day.isAfter(proforma.validUntil)) {
      throw new ProformaExpired(this.reference());
    }
    this.currentApprovalDate = day;
    this.moveTo('approved', 'approve', null, day, context, ProformaApproved);
    this.deriveMissingObligations(context.proforma);
    this.assertObligationsConsistent();
  }

  /** Back to awaiting, with a reason; the approval date is cleared. */
  stepBack(
    expected: ProformaStatusName,
    reason: string | null,
    context: ProformaWriteContext,
  ): void {
    this.assertMayMove(expected, 'step-back');
    this.assertNoneSettled(this.activeObligations(), context.settled);
    this.assertNotHeldByConversions();
    const given = requiredReason(reason, this.reference());
    this.takeOut(() => true, 'stepped-back', context);
    this.currentApprovalDate = null;
    this.moveTo(
      'awaiting',
      'step-back',
      given,
      null,
      context,
      ProformaSteppedBack,
    );
    this.assertObligationsConsistent();
  }

  /**
   * Voids, with a reason, remembering the status before (an approved one
   * keeps its approval date, for a reopen). `ending` is `endingBy('void')`
   * read under the customer's lock: refused when blocked, and every payment
   * still on an obligation must be one it frees. `replacedBy` is the new
   * pro-forma whose replacement voids this one (area 7b).
   */
  voidProforma(
    expected: ProformaStatusName,
    reason: string | null,
    context: ProformaWriteContext,
    ending: ProformaEnding,
    replacedBy: ProformaSnapshot | null = null,
  ): void {
    this.assertMayMove(expected, 'void');
    const given = requiredReason(reason, this.reference());
    this.assertNotBlocked(ending);
    this.assertNotHeldByConversions();
    this.assertNoneSettled(
      this.activeObligations(),
      context.settled.without(
        new Set(
          ending.freed
            .filter(({ settlement, freed }) => freed === settlement.amount)
            .map(({ settlement }) => settlement.id),
        ),
      ),
    );
    this.takeOut(() => true, 'voided', context);
    this.statusBefore = this.currentStatus;
    this.moveTo(
      'void',
      'void',
      given,
      null,
      context,
      ProformaVoided,
      replacedBy,
    );
    this.assertObligationsConsistent();
  }

  /**
   * Closes an approved pro-forma, with a reason; `ending` is
   * `endingBy('close')` and `replacedBy` as for a void (area 7b).
   */
  close(
    expected: ProformaStatusName,
    reason: string | null,
    context: ProformaWriteContext,
    ending: ProformaEnding,
    replacedBy: ProformaSnapshot | null = null,
  ): void {
    this.assertMayMove(expected, 'close');
    const given = requiredReason(reason, this.reference());
    this.assertNotBlocked(ending);
    // A closed pro-forma's firm obligations stay counted (BRD §4.1): what
    // the close releases of a prepayment is settled on the customer's account.
    this.takeOut(
      (obligation) => obligation.kind === 'forecast',
      'closed',
      context,
    );
    this.statusBefore = this.currentStatus;
    this.moveTo(
      'closed',
      'close',
      given,
      null,
      context,
      ProformaClosed,
      replacedBy,
    );
    this.assertObligationsConsistent();
  }

  /**
   * Back to the status before the void or close, with a reason — approved
   * with its earlier approval date. Not held to the validity date: only a
   * fresh approval is. Refused, before the reason, while another pro-forma
   * `replaced` this one (area 7b).
   */
  reopen(
    expected: ProformaStatusName,
    reason: string | null,
    context: ProformaWriteContext,
    replaced: boolean,
  ): void {
    this.assertMayMove(expected, 'reopen');
    if (replaced) throw new ProformaReplaced(this.reference());
    const given = requiredReason(reason, this.reference());
    // Never null here: void and close set it, and `fromPersistence` refuses
    // a void or closed record without it.
    const back = this.statusBefore!;
    const closedBy =
      this.currentStatus === 'closed' ? this.closingVersion() : null;
    this.statusBefore = null;
    this.moveTo(back, 'reopen', given, null, context, ProformaReopened);
    if (closedBy !== null) {
      this.restoreReturnedClosedBy(closedBy);
      this.restoreForecastsClosedBy(closedBy, context.proforma);
    }
    this.deriveMissingObligations(context.proforma);
    this.assertObligationsConsistent();
  }

  /**
   * Saves the settlement terms (design §5.1–§5.3), while awaiting or
   * approved: the version the user saw, then the status, then — approved
   * only — a reason (awaiting ignores it: nothing is counted yet), then the
   * terms against the pro-forma and the schedule. Approved, every active
   * obligation goes out (`terms-changed`) and a fresh set is derived when
   * the new terms are complete.
   */
  saveTerms(
    expectedVersion: number,
    terms: SettlementTerms,
    reason: string | null,
    context: ProformaWriteContext,
  ): void {
    const given = this.assertMayChangeTerms(
      expectedVersion,
      reason,
      context.settled,
    );
    terms.assertAcceptable(context.proforma, this.schedule, this.reference());
    const before = this.terms;
    this.terms = terms;
    if (this.currentStatus === 'approved') {
      this.takeOut(() => true, 'terms-changed', context);
      this.deriveMissingObligations(context.proforma);
    }
    const Event =
      before === null ? ProformaTermsRegistered : ProformaTermsChanged;
    this.record(
      before === null ? 'register-terms' : 'change-terms',
      given,
      context,
    );
    this.recordThat(
      new Event(
        this.reference(),
        context.proforma.number,
        context.proforma.customer?.name ?? null,
        this.currentStatus,
        given,
        before === null ? null : termSnapshots(before),
        termSnapshots(terms),
      ),
    );
    this.assertObligationsConsistent();
  }

  /**
   * Saves the delivery schedule (design T3, §5.3), checked like `saveTerms`,
   * then for its dates and the deliveries the terms name. Approved, only the
   * obligations depending on a delivery whose date changed go out
   * (`delivery-date-changed`), coming back re-dated where the new date is
   * known; then terms the save made complete get their obligations.
   */
  saveDeliveries(
    expectedVersion: number,
    schedule: DeliverySchedule,
    reason: string | null,
    context: ProformaWriteContext,
  ): void {
    const given = this.assertMayChangeDeliveries(expectedVersion, reason);
    schedule.assertAcceptable(
      context.proforma.date,
      this.terms,
      this.reference(),
    );
    const before = this.schedule;
    // «ثبت» only for the first save, whatever was saved since — an emptied
    // schedule saved again is a change.
    const first = !this.movesSoFar.some(
      (entry) => entry.move === 'register-deliveries',
    );
    this.schedule = schedule;
    if (this.currentStatus === 'approved') {
      this.redateObligations(before, context);
      this.deriveMissingObligations(context.proforma);
    }
    const Event = first
      ? ProformaDeliveriesRegistered
      : ProformaDeliveriesChanged;
    this.record(
      first ? 'register-deliveries' : 'change-deliveries',
      given,
      context,
    );
    this.recordThat(
      new Event(
        this.reference(),
        context.proforma.number,
        context.proforma.customer?.name ?? null,
        this.currentStatus,
        given,
        deliverySnapshots(before),
        deliverySnapshots(schedule),
      ),
    );
    this.assertObligationsConsistent();
  }

  /** (Area 7b) how a replacement ends this pro-forma: closed once an invoice is converted on it, else void; `null` when it already is either. */
  endingWhenReplaced(): 'void' | 'close' | null {
    if (this.currentStatus === 'awaiting') return 'void';
    if (this.currentStatus !== 'approved') return null;
    return this.heldByConversions() ? 'close' : 'void';
  }

  /** Whether the pro-forma may be linked to an old one now (area 7b, the contract's `canLink`). */
  mayLink(proforma: Pick<ProformaSummary, 'customer'>): boolean {
    return this.linkRefusal(proforma) === null;
  }

  /**
   * A link's checks before those of the old pro-forma (area 7b), in the
   * contract's order: the version the user saw; awaiting or approved, with a
   * detail code; no link in force.
   */
  assertMayLink(
    expectedVersion: number,
    proforma: Pick<ProformaSummary, 'customer'>,
  ): void {
    if (expectedVersion !== this.version()) {
      throw new ProformaChanged(this.reference());
    }
    const refusal = this.linkRefusal(proforma);
    if (refusal !== null) throw refusal;
  }

  /**
   * Records that this pro-forma replaces, or adds to, the old one
   * `targetReference` (area 7b, design §5.4): `assertMayLink`, then the
   * reason — a replacement's required, an add-on's optional. The status
   * stays, and ending the old one is its own record's. What needs other
   * records — the same customer, no circle, not replaced already — is the
   * caller's to check, in between.
   */
  linkTo(
    expectedVersion: number,
    kind: LinkKind,
    targetReference: string,
    targetNumber: string,
    reason: string | null,
    context: Pick<ProformaWriteContext, 'proforma' | 'by' | 'at'>,
  ): void {
    const { proforma, by, at } = context;
    this.assertMayLink(expectedVersion, proforma);
    const given =
      kind === 'replacement'
        ? requiredReason(reason, this.reference())
        : optionalReason(reason);
    this.linksSoFar.push(
      ProformaLink.made({ kind, targetReference, reason: given, by, at }),
    );
    this.record(
      kind === 'replacement' ? 'link-replacement' : 'link-add-on',
      given,
      context,
      { linkedReference: targetReference },
    );
    this.recordThat(
      new ProformaLinked(
        this.reference(),
        proforma.number,
        proforma.customer?.name ?? null,
        kind,
        { reference: targetReference, number: targetNumber },
        given,
      ),
    );
  }

  /**
   * Removes the link in force (area 7b, design §5.4), in any status: there
   * is one, then the version the user saw, then the reason. Changes neither
   * pro-forma's status. `subject` names both as the sales data has them now,
   * `null` where it no longer does.
   */
  removeLink(
    expectedVersion: number,
    reason: string | null,
    context: Pick<ProformaWriteContext, 'by' | 'at'>,
    subject: {
      readonly number: string | null;
      readonly customerName: string | null;
      readonly targetNumber: string | null;
    },
  ): void {
    const link = this.linkInForce();
    if (link === undefined) {
      throw new ProformaLinkNotFound(this.reference());
    }
    if (expectedVersion !== this.version()) {
      throw new ProformaChanged(this.reference());
    }
    const given = requiredReason(reason, this.reference());
    const { by, at } = context;
    link.markRemoved({ by, at, reason: given, version: this.version() + 1 });
    const { kind, targetReference } = link.view();
    this.record('remove-link', given, context, {
      linkedReference: targetReference,
    });
    this.recordThat(
      new ProformaLinkRemoved(
        this.reference(),
        subject.number,
        subject.customerName,
        kind,
        { reference: targetReference, number: subject.targetNumber },
        given,
      ),
    );
  }

  private linkInForce(): ProformaLink | undefined {
    return this.linksSoFar.find((link) => link.inForce());
  }

  private linkRefusal({
    customer,
  }: Pick<ProformaSummary, 'customer'>): Error | null {
    const open =
      this.currentStatus === 'awaiting' || this.currentStatus === 'approved';
    if (!open || customer === null) {
      return new ProformaNotLinkable(this.reference());
    }
    return this.linkInForce() === undefined
      ? null
      : new ProformaAlreadyLinked(this.reference());
  }

  /**
   * The proposal for converting `invoice` (design §5.2), refused like a
   * conversion's checks 4–8: approved, terms complete and obligations
   * matching against the final amount now, the invoice not converted
   * already, its amount above 0.
   */
  proposeConversion(
    invoice: LinkedInvoice,
    proforma: ProformaSummary,
  ): ConversionProposal {
    this.assertMayConvert(invoice, proforma);
    return this.proposalFor(invoice, proforma);
  }

  /**
   * Converts `invoice` into firm obligations as `request` asks (design
   * §5.3–§5.4), checked in the contract's order: the version the user saw,
   * the invoice's amount the proposal was made from, the proposal's checks
   * (`proposeConversion`), then the request against the proposal and — when
   * it differs — the reason. Each firm row becomes an active firm obligation
   * of its term linked to the conversion; each forecast shrunk (or whose
   * remainder's date moved) goes out, `converted`, and comes back with the
   * remainder when there is one.
   */
  convertInvoice(
    expectedVersion: number,
    invoice: LinkedInvoice,
    expectedInvoiceAmount: bigint,
    request: ConversionRequest,
    reason: string | null,
    context: ProformaWriteContext,
  ): void {
    if (expectedVersion !== this.version()) {
      throw new ProformaChanged(this.reference());
    }
    if (expectedInvoiceAmount !== invoice.amountForProforma) {
      throw new InvoiceAmountChanged(this.reference(), invoice.reference);
    }
    const { proforma } = context;
    this.assertMayConvert(invoice, proforma);
    const proposal = this.proposalFor(invoice, proforma);
    const assessed = assessConversionRequest(
      proposal,
      request,
      proforma.date,
      this.reference(),
    );
    const given = assessed.differsFromProposal
      ? requiredReason(reason, this.reference())
      : optionalReason(reason);
    const outVersion = this.version() + 1;
    const conversionId = Identity.new();
    for (const row of request.firm) {
      const term = proposal.firm.find(
        (each) => each.termPosition === row.termPosition,
      )!;
      this.obligationsSoFar.push(
        Obligation.derived({
          termPosition: row.termPosition,
          termTitle: term.termTitle,
          kind: 'firm',
          amount: row.amount,
          dueDate: row.dueDate,
          methods: term.methods,
          conversionId: conversionId.asString(),
        }),
      );
    }
    const shrinks: ConversionShrink[] = [];
    const changed: ForecastShrinkSnapshot[] = [];
    for (const row of assessed.shrinks) {
      const forecast = this.obligationNamed(row.obligationId);
      if (row.shrink === 0n && row.remainderDueDate.equals(forecast.dueDate)) {
        continue;
      }
      forecast.takeOut('converted', context.at, outVersion);
      const remainder =
        row.remainingAmount > 0n
          ? forecast.replacedBy(row.remainingAmount, row.remainderDueDate)
          : null;
      if (remainder !== null) this.obligationsSoFar.push(remainder);
      shrinks.push({
        forecastId: row.obligationId,
        shrink: row.shrink,
        returnedId: remainder?.id.asString() ?? null,
        deliveryDate: forecast.isReturned()
          ? null
          : this.followedDeliveryDate(forecast.termPosition),
      });
      changed.push({
        title: row.termTitle,
        from: row.currentAmount.toString(),
        to: row.remainingAmount.toString(),
        remainderDueDate: row.remainderDueDate.asString(),
      });
    }
    this.conversionsSoFar.push(
      InvoiceConversion.made(conversionId, {
        invoiceReference: invoice.reference,
        invoiceAmount: invoice.amountForProforma,
        prepaymentShare: proposal.prepaymentShare,
        surplus: proposal.surplus,
        shrinks,
        reason: given,
        by: context.by,
        at: context.at,
      }),
    );
    this.record('convert-invoice', given, context, {
      invoiceReference: invoice.reference,
    });
    this.recordThat(
      new InvoiceConverted(
        this.reference(),
        proforma.number,
        proforma.customer?.name ?? null,
        invoice.reference,
        invoice.number,
        invoice.amountForProforma.toString(),
        proposal.prepaymentShare.toString(),
        proposal.surplus.toString(),
        given,
        request.firm
          .toSorted((left, right) => left.termPosition - right.termPosition)
          .map((row) => ({
            title: proposal.firm.find(
              (each) => each.termPosition === row.termPosition,
            )!.termTitle,
            amount: row.amount.toString(),
            dueDate: row.dueDate.asString(),
          })),
        changed,
      ),
    );
    this.assertObligationsConsistent();
  }

  /**
   * Undoes the active conversion of `invoiceReference` (design §5.4): no
   * such conversion, the version, approved, none of its obligations settled,
   * no return of the invoice decided (area 7), then the reason. Its firm
   * obligations go out, `conversion-undone`; each forecast it shrank gets
   * the shrink back — the term's forecast active now goes out and returns
   * larger by it, dated as it is; with none active (shrunk to 0), a new one
   * of the shrink, dated like the one it took out (from its delivery now,
   * for a term following one). A forecast a return put back (area 7) gets
   * its own shrink back the same way, never its term's. The conversion is kept, marked undone.
   * `invoiceNumber` is the sales data's number now, for the event.
   */
  undoConversion(
    invoiceReference: string,
    expectedVersion: number,
    reason: string | null,
    invoiceNumber: string | null,
    context: ProformaWriteContext,
  ): void {
    const conversion = this.conversionOf(invoiceReference);
    if (conversion === undefined) {
      throw new InvoiceConversionNotFound(this.reference(), invoiceReference);
    }
    if (expectedVersion !== this.version()) {
      throw new ProformaChanged(this.reference());
    }
    if (this.currentStatus !== 'approved') {
      throw new ProformaNotApproved(this.reference());
    }
    const id = conversion.id.asString();
    this.assertNoneSettled(
      this.obligationsSoFar.filter(
        (obligation) => obligation.isActive() && obligation.conversionId === id,
      ),
      context.settled,
    );
    if (context.invoicesWithDecidedReturns === null) {
      throw new Error(
        `The return decisions of invoice ${invoiceReference} were not read`,
      );
    }
    if (context.invoicesWithDecidedReturns.has(invoiceReference)) {
      throw new InvoiceReturnDecided(invoiceReference);
    }
    const given = requiredReason(reason, this.reference());
    const outVersion = this.version() + 1;
    this.takeOut(
      (obligation) => obligation.conversionId === id,
      'conversion-undone',
      context,
    );
    for (const shrink of conversion.shrinks) {
      if (shrink.shrink === 0n) continue;
      const taken = this.obligationNamed(shrink.forecastId);
      const current = this.obligationsSoFar.find(
        (obligation) =>
          obligation.isActive() &&
          obligation.kind === 'forecast' &&
          standsWith(obligation, taken),
      );
      if (current === undefined) {
        // Only a forecast this conversion shrank to 0, with nothing of its
        // term since, comes back as the shrink; one that went out for
        // another reason (a delivery made undated, say) brings back
        // nothing here — the derivation below gives the term again whole.
        // It never derives a returned forecast (area 7), which only
        // conversions shrink while any stands: whichever took it to 0,
        // each gives back its own shrink.
        if (taken.isReturned() || this.shrunkToZeroBy(shrink, taken)) {
          this.obligationsSoFar.push(
            taken.replacedBy(shrink.shrink, this.undoneDueDate(taken, shrink)),
          );
        }
        continue;
      }
      current.takeOut('conversion-undone', context.at, outVersion);
      this.obligationsSoFar.push(
        current.replacedBy(current.amount + shrink.shrink, current.dueDate),
      );
    }
    conversion.markUndone({
      by: context.by,
      at: context.at,
      reason: given,
      version: outVersion,
    });
    // The conversion no longer active, every term its shrinks no longer
    // hold is derived as area 2 does.
    this.deriveMissingObligations(context.proforma);
    this.record('undo-conversion', given, context, { invoiceReference });
    this.recordThat(
      new ConversionUndone(
        this.reference(),
        context.proforma.number,
        context.proforma.customer?.name ?? null,
        invoiceReference,
        invoiceNumber,
        given,
      ),
    );
    this.assertObligationsConsistent();
  }

  /**
   * Puts returned goods back into forecast (area 7, design §5.3), as part of
   * the return decision on the customer's account, which checks the rest and
   * records the audit entry — so no event is recorded here. While approved,
   * then at the version the user saw. The forecast stands beside the last
   * installment term (the last term when there is none), but is never that
   * term's own: it follows no delivery and covers no term.
   */
  putBackIntoForecast(
    expectedVersion: number,
    returned: ReturnedToForecast,
    context: Pick<ProformaWriteContext, 'by' | 'at'>,
  ): void {
    if (this.currentStatus !== 'approved') {
      throw new ProformaNotApproved(this.reference());
    }
    if (expectedVersion !== this.version()) {
      throw new ProformaChanged(this.reference());
    }
    const { decisionId, amount, dueDate } = returned;
    const terms = this.terms?.list() ?? [];
    const lastInstallment = terms.findLastIndex((term) => !term.prepayment);
    const termPosition =
      lastInstallment === -1 ? terms.length - 1 : lastInstallment;
    if (
      termPosition === -1 ||
      amount <= 0n ||
      this.movesOf(decisionId).length > 0
    ) {
      throw new Error(
        `Return decision ${decisionId} cannot put ${amount} Rials back into forecast on ${this.reference()}`,
      );
    }
    this.obligationsSoFar.push(
      Obligation.derived({
        termPosition,
        termTitle: returnedForecastTitle(returned.returnNumber),
        kind: 'forecast',
        amount,
        dueDate,
        methods: terms[termPosition].methods,
        returnDecisionId: decisionId,
      }),
    );
    this.record('decide-return', null, context, {
      returnDecisionId: decisionId,
    });
    this.assertObligationsConsistent();
  }

  /**
   * Takes back what a return decision put into forecast (area 7, design
   * §5.4), as part of its undo on the customer's account: the version the
   * user saw, then its forecast not converted. The forecast goes out,
   * `return-undone` — closed, it is out already, and a reopening will not
   * bring it back.
   */
  takeBackFromForecast(
    expectedVersion: number,
    decisionId: string,
    reason: string,
    context: Pick<ProformaWriteContext, 'by' | 'at'>,
  ): void {
    if (expectedVersion !== this.version()) {
      throw new ProformaChanged(this.reference());
    }
    if (!this.returnDecisionsInForce().includes(decisionId)) {
      throw new Error(
        `Return decision ${decisionId} has nothing in forecast on ${this.reference()}`,
      );
    }
    if (this.returnedForecastConverted(decisionId)) {
      throw new ReturnedForecastConverted(decisionId);
    }
    this.takeOut(
      (obligation) => obligation.returnDecisionId === decisionId,
      'return-undone',
      context,
    );
    this.record(
      'undo-return',
      requiredReason(reason, this.reference()),
      context,
      {
        returnDecisionId: decisionId,
      },
    );
    this.assertObligationsConsistent();
  }

  /** Whether an active conversion took something of what this return decision put back (area 7, design §5.4). */
  returnedForecastConverted(decisionId: string): boolean {
    return this.activeConversions().some((conversion) =>
      conversion.shrinks.some(
        ({ forecastId, shrink }) =>
          shrink > 0n &&
          this.obligationNamed(forecastId).returnDecisionId === decisionId,
      ),
    );
  }

  /**
   * What return decisions in force put back into forecast (area 7), in Rial,
   * 0 when none: owed beyond the final amount, since the goods will be
   * invoiced twice. What each put back at first, however much of it
   * conversions have taken since.
   */
  returnedTotal(): bigint {
    let total = 0n;
    for (const decisionId of this.returnDecisionsInForce()) {
      const putBack = this.obligationsSoFar.find(
        (obligation) => obligation.returnDecisionId === decisionId,
      );
      total += putBack?.amount ?? 0n;
    }
    return total;
  }

  /**
   * The return decisions that put goods back and were not undone since,
   * oldest first — by the history, since a forecast out of the totals (the
   * pro-forma closed, or all of it converted) does not say so.
   */
  private returnDecisionsInForce(): string[] {
    return this.movesSoFar.flatMap(({ move, returnDecisionId }) =>
      move === 'decide-return' &&
      returnDecisionId !== undefined &&
      !this.movesOf(returnDecisionId).includes('undo-return')
        ? [returnDecisionId]
        : [],
    );
  }

  private movesOf(returnDecisionId: string): ProformaHistoryMove[] {
    return this.movesSoFar
      .filter((entry) => entry.returnDecisionId === returnDecisionId)
      .map((entry) => entry.move);
  }

  /** The contract's checks 4–8 of a conversion and its proposal. */
  private assertMayConvert(
    invoice: LinkedInvoice,
    proforma: ProformaSummary,
  ): void {
    const refusal = this.conversionRefusal(invoice, proforma);
    if (refusal !== null) throw refusal;
  }

  /** The first of the contract's checks 4–8 `invoice` fails, `null` when it passes them all. */
  private conversionRefusal(
    invoice: LinkedInvoice,
    proforma: ProformaSummary,
  ): Error | null {
    const reference = this.reference();
    if (this.currentStatus !== 'approved') {
      return new ProformaNotApproved(reference);
    }
    const flags = this.settlementFlags(proforma.finalAmount);
    if (flags.includes('incomplete-terms')) {
      return new SettlementTermsIncomplete(reference);
    }
    if (flags.includes('obligations-mismatch')) {
      return new ObligationsMismatch(reference);
    }
    if (this.conversionOf(invoice.reference) !== undefined) {
      return new InvoiceAlreadyConverted(reference, invoice.reference);
    }
    if (invoice.amountForProforma <= 0n) {
      return new InvoiceAmountZero(reference, invoice.reference);
    }
    return null;
  }

  private conversionOf(
    invoiceReference: string,
  ): InvoiceConversion | undefined {
    return this.activeConversions().find(
      (conversion) => conversion.invoiceReference === invoiceReference,
    );
  }

  /** §5.2 against the record now; only once `assertMayConvert` passed. */
  private proposalFor(
    invoice: LinkedInvoice,
    proforma: ProformaSummary,
  ): ConversionProposal {
    return proposeConversion({
      // Never null here: `assertMayConvert` found the terms complete.
      settlement: this.resolvedSettlement(proforma.finalAmount)!,
      approvalDate: this.currentApprovalDate!,
      invoice: { date: invoice.date, amount: invoice.amountForProforma },
      shareUsed: this.shareUsed(),
      activeForecasts: this.activeForecastsOldestReturnFirst().map(
        (obligation) => ({
          id: obligation.id.asString(),
          termPosition: obligation.termPosition,
          termTitle: obligation.termTitle,
          amount: obligation.amount,
          dueDate: obligation.dueDate,
          returnDecisionId: obligation.returnDecisionId,
        }),
      ),
    });
  }

  /** What the active conversions used of the prepayments, in Rial. */
  private shareUsed(): bigint {
    return this.activeConversions().reduce(
      (total, conversion) => total + conversion.prepaymentShare,
      0n,
    );
  }

  /** The prepayments still counted, in term order, with what is settled of each. */
  private prepaymentsStanding(settled: SettledObligations) {
    return this.activeObligations()
      .filter(
        (obligation) =>
          obligation.kind === 'firm' && !obligation.isFromConversion(),
      )
      .toSorted((left, right) => left.termPosition - right.termPosition)
      .map((obligation) => {
        const obligationId = obligation.id.asString();
        return {
          obligationId,
          amount: obligation.amount,
          settled: settled.settledOn(obligationId),
        };
      });
  }

  /** What a void frees: all that is settled of each active obligation, in reading order. */
  private everyPayment(settled: SettledObligations) {
    const active = this.obligationsInReadingOrder().filter((obligation) =>
      obligation.isActive(),
    );
    return settled.settledAmong(active).map((obligation) => {
      const obligationId = obligation.id.asString();
      return {
        obligationId,
        released: 0n,
        freed: settled.settledOn(obligationId),
      };
    });
  }

  private assertNotBlocked({ blockedBy }: ProformaEnding): void {
    if (blockedBy !== null) {
      throw new ENDING_REFUSALS[blockedBy](this.reference());
    }
  }

  /** The active forecasts; those returns put back by decision, oldest first — one replaced since keeps its place. */
  private activeForecastsOldestReturnFirst(): Obligation[] {
    const decisions = this.returnDecisionsInForce();
    const place = ({ returnDecisionId }: Obligation) =>
      returnDecisionId === null ? -1 : decisions.indexOf(returnDecisionId);
    return this.activeObligations()
      .filter((obligation) => obligation.kind === 'forecast')
      .toSorted((left, right) => place(left) - place(right));
  }

  private obligationNamed(id: string): Obligation {
    const obligation = this.obligationsSoFar.find(
      (each) => each.id.asString() === id,
    );
    if (obligation === undefined) {
      throw new Error(
        `Pro-forma status record ${this.reference()} has no obligation ${id}`,
      );
    }
    return obligation;
  }

  /**
   * The conversion shrank `taken` to 0 (no remainder came back) and no
   * forecast of its term was made since.
   */
  private shrunkToZeroBy(shrink: ConversionShrink, taken: Obligation): boolean {
    if (shrink.returnedId !== null) return false;
    const index = this.obligationsSoFar.indexOf(taken);
    return !this.obligationsSoFar.some(
      (obligation, position) =>
        position > index &&
        obligation.kind === 'forecast' &&
        standsWith(obligation, taken),
    );
  }

  /**
   * The date a forecast shrunk to 0 comes back on when its conversion is
   * undone (design §5.4): the taken-out row's — a date the user moved
   * included — re-dated from its term only when the delivery the term
   * follows has another date than it had at the conversion. A forecast a
   * return put back follows none.
   */
  private undoneDueDate(
    taken: Obligation,
    shrink: ConversionShrink,
  ): CalendarDate {
    const term = this.terms?.list().at(taken.termPosition);
    if (
      taken.isReturned() ||
      term === undefined ||
      term.deliveryNumber() === null
    ) {
      return taken.dueDate;
    }
    const now = this.followedDeliveryDate(taken.termPosition);
    const unchanged =
      now === null || shrink.deliveryDate === null
        ? now === shrink.deliveryDate
        : now.equals(shrink.deliveryDate);
    if (unchanged) return taken.dueDate;
    return (
      termDueOn(term, this.currentApprovalDate, this.schedule) ?? taken.dueDate
    );
  }

  /** The date of the delivery `termPosition`'s term follows now, or `null`. */
  private followedDeliveryDate(termPosition: number): CalendarDate | null {
    const number =
      this.terms?.list().at(termPosition)?.deliveryNumber() ?? null;
    if (number === null) return null;
    return this.schedule.deliveryNumbered(number)?.date ?? null;
  }

  /** What active conversions shrank of `termPosition`'s own forecasts, not of one a return put back. */
  private activeShrinkOn(termPosition: number): bigint {
    let total = 0n;
    for (const conversion of this.activeConversions()) {
      for (const shrink of conversion.shrinks) {
        const forecast = this.obligationNamed(shrink.forecastId);
        if (!forecast.isReturned() && forecast.termPosition === termPosition) {
          total += shrink.shrink;
        }
      }
    }
    return total;
  }

  /** A term's own active obligation exists (an invoice's firm ones, and what a return put back, aside). */
  private termIsCovered(termPosition: number): boolean {
    return this.obligationsSoFar.some(
      (obligation) =>
        obligation.isActive() &&
        !obligation.isFromConversion() &&
        !obligation.isReturned() &&
        obligation.termPosition === termPosition,
    );
  }

  /**
   * What the active obligations leave of the final amount now — their
   * total less the active conversions' surplus, which no forecast held, and
   * what returns put back into forecast, which comes on top (area 7).
   */
  private roomLeft(proforma: ProformaSummary): bigint {
    return (
      proforma.finalAmount +
      this.activeConversionSurplus() +
      this.returnedTotal() -
      this.activeObligationsTotal()
    );
  }

  /** The version the last close produced. */
  private closingVersion(): number {
    const index = this.movesSoFar.findLastIndex(
      (entry) => entry.move === 'close',
    );
    return index + 1;
  }

  /**
   * Reopening a closed pro-forma (area 7, design §5.6): what its close took
   * out of returned forecasts comes back as it was, while the decision is
   * still in force — whatever the terms and the final amount are now, since
   * it comes from neither. First, so the terms' own see the room it leaves.
   */
  private restoreReturnedClosedBy(closingVersion: number): void {
    const inForce = this.returnDecisionsInForce();
    const closed = this.obligationsSoFar.filter(
      ({ outReason, outVersion, returnDecisionId }) =>
        outReason === 'closed' &&
        outVersion === closingVersion &&
        returnDecisionId !== null &&
        inForce.includes(returnDecisionId),
    );
    for (const forecast of closed) {
      this.obligationsSoFar.push(
        forecast.replacedBy(forecast.amount, forecast.dueDate),
      );
    }
  }

  /**
   * Reopening a closed pro-forma (area 3, design §5.6): the forecasts its
   * close took out of a term an active conversion shrank come back as they
   * were — amount and date, the shrinking kept — instead of being derived
   * again; each still capped, in term order, so the active obligations never
   * exceed the final amount now (area 2's design §3), and only while the
   * terms are complete then. Every other term is derived again as area 2
   * does, so with no active conversion a reopen is area 2's.
   */
  private restoreForecastsClosedBy(
    closingVersion: number,
    proforma: ProformaSummary,
  ): void {
    const settlement = this.resolvedSettlement(proforma.finalAmount);
    if (settlement === null || !settlement.complete) return;
    let room = this.roomLeft(proforma);
    const closed = this.obligationsSoFar
      .filter(
        (obligation) =>
          obligation.outReason === 'closed' &&
          obligation.outVersion === closingVersion &&
          !obligation.isReturned() &&
          this.activeShrinkOn(obligation.termPosition) > 0n,
      )
      .toSorted((left, right) => left.termPosition - right.termPosition);
    for (const forecast of closed) {
      const amount = smallerOf(forecast.amount, room);
      if (amount <= 0n) continue;
      room -= amount;
      this.obligationsSoFar.push(forecast.replacedBy(amount, forecast.dueDate));
    }
  }

  /**
   * A terms save's checks: the version, the status, then — approved — no
   * settled obligation it would take out (area 4, §5.7), then no active
   * conversion (area 3, §5.6), then the reason (approved only); the reason
   * to keep.
   */
  private assertMayChangeTerms(
    expectedVersion: number,
    reason: string | null,
    settled: SettledObligations,
  ): string | null {
    this.assertSettlementEditable(expectedVersion);
    if (this.currentStatus === 'approved') {
      this.assertNoneSettled(this.activeObligations(), settled);
    }
    if (this.activeConversions().length > 0) {
      throw new SettlementTermsLockedByConversion(this.reference());
    }
    return this.reasonWhileApproved(reason);
  }

  /**
   * A deliveries save's checks: the version, the status, then the reason
   * (approved only); the reason to keep. It never takes a firm obligation
   * out — those it re-dates are forecasts (`redateObligations`) — so no
   * settlement can hold it.
   */
  private assertMayChangeDeliveries(
    expectedVersion: number,
    reason: string | null,
  ): string | null {
    this.assertSettlementEditable(expectedVersion);
    return this.reasonWhileApproved(reason);
  }

  private assertSettlementEditable(expectedVersion: number): void {
    if (expectedVersion !== this.version()) {
      throw new ProformaChanged(this.reference());
    }
    if (this.currentStatus === 'void' || this.currentStatus === 'closed') {
      throw new SettlementNotEditable(this.reference());
    }
  }

  private reasonWhileApproved(reason: string | null): string | null {
    return this.currentStatus === 'approved'
      ? requiredReason(reason, this.reference())
      : null;
  }

  /** Takes the active obligations `which` picks out of the totals, by this write. */
  private takeOut(
    which: (obligation: Obligation) => boolean,
    outReason: ObligationOutReason,
    context: Pick<ProformaWriteContext, 'at'>,
  ): void {
    const outVersion = this.version() + 1;
    for (const obligation of this.obligationsSoFar) {
      if (obligation.isActive() && which(obligation)) {
        obligation.takeOut(outReason, context.at, outVersion);
      }
    }
  }

  /**
   * The active obligations whose term follows a delivery whose date the
   * new schedule changed go out; each comes back, same amount — a forecast
   * a conversion shrank keeps its shrunk amount — re-dated from the new date
   * when there is one.
   */
  private redateObligations(
    before: DeliverySchedule,
    context: ProformaWriteContext,
  ): void {
    const terms = this.terms;
    if (terms === null) return;
    const moved = (obligation: Obligation): boolean => {
      // An invoice's firm obligations never move (§5.6), nor does what a
      // return put back (area 7).
      if (obligation.isFromConversion() || obligation.isReturned()) {
        return false;
      }
      const number =
        terms.list().at(obligation.termPosition)?.deliveryNumber() ?? null;
      if (number === null) return false;
      const was = before.deliveryNumbered(number)?.date ?? null;
      const now = this.schedule.deliveryNumbered(number)?.date ?? null;
      return was !== null && (now === null || !now.equals(was));
    };
    const redated = this.obligationsSoFar.filter(
      (obligation) => obligation.isActive() && moved(obligation),
    );
    // A prepayment never follows a delivery (`SettlementPrepaymentDueBasis`)
    // and a conversion's never moves, so only forecasts are re-dated — which
    // is why a deliveries save needs no settlement check (area 4, §5.7).
    if (redated.some((obligation) => obligation.kind === 'firm')) {
      throw new Error(
        `A deliveries save of ${this.reference()} would re-date a firm obligation`,
      );
    }
    this.takeOut(moved, 'delivery-date-changed', context);
    for (const obligation of redated) {
      const term = terms.list()[obligation.termPosition];
      const dueDate = termDueOn(term, this.currentApprovalDate, this.schedule);
      if (dueDate !== null) {
        this.obligationsSoFar.push(obligation.redatedTo(dueDate));
      }
    }
  }

  /**
   * While approved with terms complete now, an obligation for every term
   * without an active one, at its amount against the final amount now — but
   * capped, in term order, so the active obligations never add up to more
   * than that amount (design §3): those kept hold the amounts they were
   * derived with, which a fallen final amount may no longer leave room for.
   * A term left no room gets none. What active conversions shrank of a
   * term's forecast is not derived again (area 3), and their surplus is
   * room the firm obligations already took.
   */
  private deriveMissingObligations(proforma: ProformaSummary): void {
    if (this.currentStatus !== 'approved') return;
    const settlement = this.resolvedSettlement(proforma.finalAmount);
    if (settlement === null || !settlement.complete) return;
    let room = this.roomLeft(proforma);
    for (const [termPosition, resolved] of settlement.terms.entries()) {
      // Never null here: complete terms on an approved pro-forma are all dated.
      if (this.termIsCovered(termPosition) || resolved.dueOn === null) continue;
      const amount = smallerOf(
        resolved.resolvedAmount - this.activeShrinkOn(termPosition),
        room,
      );
      if (amount <= 0n) continue;
      room -= amount;
      this.obligationsSoFar.push(
        Obligation.derived({
          termPosition,
          termTitle: resolved.title,
          kind: kindOf(resolved.term),
          amount,
          dueDate: resolved.dueOn,
          methods: resolved.term.methods,
        }),
      );
    }
  }

  /**
   * What every write leaves of the obligations, checked at the end of each
   * and on loading a record (a plain `Error`, so a 500): at most one active
   * obligation of a term's own per term (an invoice's firm ones aside), and
   * one forecast per return decision (area 7); none active without terms; none active unless
   * approved — or closed, with only firm ones still owed (BRD §4.1).
   */
  private assertObligationsConsistent(): void {
    const active = this.obligationsSoFar.filter((obligation) =>
      obligation.isActive(),
    );
    if (active.length === 0) return;
    const record = `Pro-forma status record ${this.reference()}`;
    const returned = active.filter((obligation) => obligation.isReturned());
    if (
      new Set(returned.map((each) => each.returnDecisionId)).size <
      returned.length
    ) {
      throw new Error(
        `${record} has two active forecasts for one return decision`,
      );
    }
    const ownActive = active.filter(
      (obligation) =>
        !obligation.isFromConversion() && !obligation.isReturned(),
    );
    const terms = new Set(
      ownActive.map((obligation) => obligation.termPosition),
    );
    if (terms.size < ownActive.length) {
      throw new Error(`${record} has two active obligations for one term`);
    }
    if (this.terms === null) {
      throw new Error(`${record} has active obligations and no terms`);
    }
    if (this.currentStatus === 'closed') {
      if (active.some((obligation) => obligation.kind === 'forecast')) {
        throw new Error(
          `${record} is closed with an active forecast obligation`,
        );
      }
      return;
    }
    if (this.currentStatus !== 'approved') {
      throw new Error(
        `${record} is ${this.currentStatus} with active obligations`,
      );
    }
  }

  /** What area 2's flags and resolution read of the record. */
  private standing() {
    return {
      status: this.currentStatus,
      approvalDate: this.currentApprovalDate,
      terms: this.terms,
      deliveries: this.schedule,
      activeObligationsTotal: this.activeObligationsTotal(),
      activeConversionSurplus: this.activeConversionSurplus(),
      returnedTotal: this.returnedTotal(),
    };
  }

  /** A terms or deliveries save, a conversion, a returned forecast, a link, or an undo of any, in the history: the status kept. */
  private record(
    move: ProformaHistoryMove,
    reason: string | null,
    context: Pick<ProformaWriteContext, 'by' | 'at'>,
    about: Partial<
      Pick<
        ProformaMove,
        'invoiceReference' | 'returnDecisionId' | 'linkedReference'
      >
    > = {},
  ): void {
    this.movesSoFar.push({
      move,
      fromStatus: this.currentStatus,
      toStatus: this.currentStatus,
      by: context.by,
      at: context.at,
      reason,
      approvalDate: null,
      invoiceReference: null,
      ...about,
    });
  }

  /** The status the user saw, then the move from it. */
  private assertMayMove(
    expected: ProformaStatusName,
    move: ProformaMoveName,
  ): void {
    if (expected !== this.currentStatus) {
      throw new ProformaStatusChanged(this.reference());
    }
    if (!MOVES_FROM[move].includes(this.currentStatus)) {
      throw new ProformaMoveNotAllowed(this.reference());
    }
  }

  private assertNotHeldByConversions(): void {
    if (this.heldByConversions()) {
      throw new ProformaHasConvertedInvoices(this.reference());
    }
  }

  private activeObligations(): Obligation[] {
    return this.obligationsSoFar.filter((obligation) => obligation.isActive());
  }

  /**
   * An obligation with an active settlement never goes out (area 4, design
   * §5.7): refused, naming those of `leaving` that are settled, in reading
   * order.
   */
  private assertNoneSettled(
    leaving: readonly Obligation[],
    settled: SettledObligations,
  ): void {
    if (!settled.readUnderLock) {
      throw new Error(
        `The settlements of ${this.reference()} were read without the customer lock`,
      );
    }
    const held = settled.settledAmong(
      this.obligationsInReadingOrder().filter((obligation) =>
        leaving.includes(obligation),
      ),
    );
    if (held.length === 0) return;
    throw new ObligationSettled(
      this.reference(),
      held.map((obligation) => ({
        termTitle: obligation.termTitle,
        invoiceReference: this.invoiceOf(obligation),
      })),
    );
  }

  /** An active conversion holds a void and a step back (design C6). */
  private heldByConversions(): boolean {
    return this.activeConversions().length > 0;
  }

  private moveTo(
    toStatus: ProformaStatusName,
    move: ProformaMoveName,
    reason: string | null,
    approvalDate: CalendarDate | null,
    context: ProformaWriteContext,
    Event: MovedEvent,
    linkedProforma: ProformaSnapshot | null = null,
  ): void {
    const fromStatus = this.currentStatus;
    this.currentStatus = toStatus;
    this.movesSoFar.push({
      move,
      fromStatus,
      toStatus,
      by: context.by,
      at: context.at,
      reason,
      approvalDate,
      invoiceReference: null,
      ...(linkedProforma === null
        ? {}
        : { linkedReference: linkedProforma.reference }),
    });
    this.recordThat(
      new Event(
        this.reference(),
        context.proforma.number,
        context.proforma.customer?.name ?? null,
        fromStatus,
        toStatus,
        reason,
        approvalDate?.asString() ?? null,
        linkedProforma,
      ),
    );
  }
}

/** What refuses a void or a close, by what blocks it. */
const ENDING_REFUSALS: Readonly<
  Record<EndingBlocker, new (reference: string) => Error>
> = {
  'converted-invoices': ProformaHasConvertedInvoices,
  'unconverted-invoice': ProformaHasUnconvertedInvoices,
  'other-account': ProformaSettledFromAnotherAccount,
  'bounced-cheque': ProformaChequeBounced,
  'no-detail-code': ProformaWithoutDetailCode,
};

/** The smaller of two amounts (`Math.min` takes no `bigint`). */
function smallerOf(left: bigint, right: bigint): bigint {
  if (left < right) return left;
  return right;
}

/** Both are the same term's own forecast, or both what one return decision put back (area 7). */
function standsWith(left: Obligation, right: Obligation): boolean {
  return (
    left.termPosition === right.termPosition &&
    left.returnDecisionId === right.returnDecisionId
  );
}

function kindOf(term: SettlementTerm): ObligationKind {
  return term.prepayment ? 'firm' : 'forecast';
}

function termSnapshots(terms: SettlementTerms): SettlementTermSnapshot[] {
  const titles = terms.titles();
  return terms.list().map((term, index) => {
    const { amount, due } = term;
    return {
      title: titles[index],
      prepayment: term.prepayment,
      amountKind: amount.kind,
      amount: amountAsEntered(amount),
      methods: [...term.methods],
      dueBasis: due.basis,
      dueDate: due.basis === 'date' ? due.date.asString() : null,
      dueDays: due.basis === 'date' ? null : due.days,
      deliveryNumber: term.deliveryNumber(),
    };
  });
}

function deliverySnapshots(schedule: DeliverySchedule): DeliverySnapshot[] {
  return schedule.list().map((delivery) => ({
    number: delivery.number,
    date: delivery.date?.asString() ?? null,
    note: delivery.note,
  }));
}

function assertConsistent(state: ProformaStatusState): void {
  const { reference, status, approvalDate, statusBeforeClosing } = state;
  const closedOff = status === 'void' || status === 'closed';
  if (closedOff && statusBeforeClosing === null) {
    throw new Error(
      `Pro-forma status record ${reference} is ${status} without the status it had before`,
    );
  }
  if (status === 'closed' && statusBeforeClosing !== 'approved') {
    throw new Error(
      `Pro-forma status record ${reference} is closed from ${statusBeforeClosing}, not from approved`,
    );
  }
  if (status === 'approved' && approvalDate === null) {
    throw new Error(
      `Pro-forma status record ${reference} is approved without an approval date`,
    );
  }
  if (
    closedOff &&
    statusBeforeClosing === 'approved' &&
    approvalDate === null
  ) {
    throw new Error(
      `Pro-forma status record ${reference} is ${status} from approved without an approval date`,
    );
  }
}

export { REASON_MAX_LENGTH as PROFORMA_MOVE_REASON_MAX_LENGTH } from './value/reason';
