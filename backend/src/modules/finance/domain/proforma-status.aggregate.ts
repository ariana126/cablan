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
import { ProformaReopened } from './events/proforma-reopened.event';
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
import { ObligationSettled } from './exceptions/obligation-settled.exception';
import { ObligationsMismatch } from './exceptions/obligations-mismatch.exception';
import { ProformaChanged } from './exceptions/proforma-changed.exception';
import { ProformaExpired } from './exceptions/proforma-expired.exception';
import { ProformaHasConvertedInvoices } from './exceptions/proforma-has-converted-invoices.exception';
import { ProformaMoveNotAllowed } from './exceptions/proforma-move-not-allowed.exception';
import { ProformaNotApproved } from './exceptions/proforma-not-approved.exception';
import { ProformaStatusChanged } from './exceptions/proforma-status-changed.exception';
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
} from './value/obligation';
import {
  invoiceFlags,
  ProformaFlag,
  settlementFlags,
} from './value/proforma-flags';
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
import { SettlementTerm, TermAmount } from './value/settlement-term';
import {
  ResolvedSettlement,
  resolveSettlement,
  SettlementTerms,
  termDueOn,
} from './value/settlement-terms';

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
 */
export class ProformaStatus extends AggregateRoot {
  private readonly movesSoFar: ProformaMove[];
  private readonly loadedMoves: number;
  private readonly obligationsSoFar: Obligation[];
  private readonly loadedObligations: number;
  private readonly conversionsSoFar: InvoiceConversion[];
  private readonly loadedConversions: number;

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
  ) {
    super(Identity.fromString(reference));
    this.movesSoFar = [...moves];
    this.loadedMoves = moves.length;
    this.obligationsSoFar = [...obligations];
    this.loadedObligations = obligations.length;
    this.conversionsSoFar = [...conversions];
    this.loadedConversions = conversions.length;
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
    );
  }

  /**
   * A stored record, refused loudly (a plain `Error`, so a 500) when it
   * breaks what the moves guarantee: a void or closed one remembers the
   * status before it — `approved` for a closed one — and an approved one, or
   * a void or closed one that was approved, has its approval date; and its
   * obligations hold what every write leaves (`assertObligationsConsistent`).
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
    );
    record.assertObligationsConsistent();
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
   * step back or a void while a conversion is active (area 3) or an
   * obligation has an active settlement (area 4, `settled`).
   */
  allowedMoves(settled: SettledObligations): ProformaMoveName[] {
    return PROFORMA_MOVE_NAMES.filter(
      (move) =>
        MOVES_FROM[move].includes(this.currentStatus) &&
        !this.heldByConversions(move) &&
        !(
          takesEveryObligationOut(move) &&
          this.settledActive(settled).length > 0
        ),
    );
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
    this.assertMayMove(expected, 'step-back', context.settled);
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
   * keeps its approval date, for a reopen).
   */
  voidProforma(
    expected: ProformaStatusName,
    reason: string | null,
    context: ProformaWriteContext,
  ): void {
    this.assertMayMove(expected, 'void', context.settled);
    const given = requiredReason(reason, this.reference());
    this.takeOut(() => true, 'voided', context);
    this.statusBefore = this.currentStatus;
    this.moveTo('void', 'void', given, null, context, ProformaVoided);
    this.assertObligationsConsistent();
  }

  /** Closes an approved pro-forma, with a reason. */
  close(
    expected: ProformaStatusName,
    reason: string | null,
    context: ProformaWriteContext,
  ): void {
    this.assertMayMove(expected, 'close');
    const given = requiredReason(reason, this.reference());
    // A closed pro-forma's firm obligations stay owed (BRD §4.1).
    this.takeOut(
      (obligation) => obligation.kind === 'forecast',
      'closed',
      context,
    );
    this.statusBefore = this.currentStatus;
    this.moveTo('closed', 'close', given, null, context, ProformaClosed);
    this.assertObligationsConsistent();
  }

  /**
   * Back to the status before the void or close, with a reason — approved
   * with its earlier approval date. Not held to the validity date: only a
   * fresh approval is.
   */
  reopen(
    expected: ProformaStatusName,
    reason: string | null,
    context: ProformaWriteContext,
  ): void {
    this.assertMayMove(expected, 'reopen');
    const given = requiredReason(reason, this.reference());
    // Never null here: void and close set it, and `fromPersistence` refuses
    // a void or closed record without it.
    const back = this.statusBefore!;
    const closedBy =
      this.currentStatus === 'closed' ? this.closingVersion() : null;
    this.statusBefore = null;
    this.moveTo(back, 'reopen', given, null, context, ProformaReopened);
    if (closedBy !== null) {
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
        deliveryDate: this.followedDeliveryDate(forecast.termPosition),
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
    this.record('convert-invoice', given, context, invoice.reference);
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
   * such conversion, the version, approved, then the reason. Its firm
   * obligations go out, `conversion-undone`; each forecast it shrank gets
   * the shrink back — the term's forecast active now goes out and returns
   * larger by it, dated as it is; with none active (shrunk to 0), a new one
   * of the shrink, dated like the one it took out (from its delivery now,
   * for a term following one). The conversion is kept, marked undone.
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
          obligation.termPosition === taken.termPosition,
      );
      if (current === undefined) {
        // Only a forecast this conversion shrank to 0, with nothing of its
        // term since, comes back as the shrink; one that went out for
        // another reason (a delivery made undated, say) brings back
        // nothing here — the derivation below gives the term again whole.
        if (this.shrunkToZeroBy(shrink, taken)) {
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
    this.record('undo-conversion', given, context, invoiceReference);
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
      shareUsed: this.activeConversions().reduce(
        (total, conversion) => total + conversion.prepaymentShare,
        0n,
      ),
      activeForecasts: this.obligationsSoFar
        .filter(
          (obligation) =>
            obligation.isActive() && obligation.kind === 'forecast',
        )
        .map((obligation) => ({
          id: obligation.id.asString(),
          termPosition: obligation.termPosition,
          termTitle: obligation.termTitle,
          amount: obligation.amount,
          dueDate: obligation.dueDate,
        })),
    });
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
        obligation.termPosition === taken.termPosition,
    );
  }

  /**
   * The date a forecast shrunk to 0 comes back on when its conversion is
   * undone (design §5.4): the taken-out row's — a date the user moved
   * included — re-dated from its term only when the delivery the term
   * follows has another date than it had at the conversion.
   */
  private undoneDueDate(
    taken: Obligation,
    shrink: ConversionShrink,
  ): CalendarDate {
    const term = this.terms?.list().at(taken.termPosition);
    if (term === undefined || term.deliveryNumber() === null) {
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

  /** What active conversions shrank of `termPosition`'s forecasts. */
  private activeShrinkOn(termPosition: number): bigint {
    let total = 0n;
    for (const conversion of this.activeConversions()) {
      for (const shrink of conversion.shrinks) {
        if (
          this.obligationNamed(shrink.forecastId).termPosition === termPosition
        ) {
          total += shrink.shrink;
        }
      }
    }
    return total;
  }

  /** A term's own active obligation exists (an invoice's firm ones aside). */
  private termIsCovered(termPosition: number): boolean {
    return this.obligationsSoFar.some(
      (obligation) =>
        obligation.isActive() &&
        !obligation.isFromConversion() &&
        obligation.termPosition === termPosition,
    );
  }

  /**
   * What the active obligations leave of the final amount now — their
   * total less the active conversions' surplus, which no forecast held.
   */
  private roomLeft(proforma: ProformaSummary): bigint {
    return (
      proforma.finalAmount +
      this.activeConversionSurplus() -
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
    context: ProformaWriteContext,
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
      // An invoice's firm obligations never move (§5.6).
      if (obligation.isFromConversion()) return false;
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
   * obligation of a term's own per term (an invoice's firm ones aside); none active without terms; none active unless
   * approved — or closed, with only firm ones still owed (BRD §4.1).
   */
  private assertObligationsConsistent(): void {
    const active = this.obligationsSoFar.filter((obligation) =>
      obligation.isActive(),
    );
    if (active.length === 0) return;
    const record = `Pro-forma status record ${this.reference()}`;
    const ownActive = active.filter(
      (obligation) => !obligation.isFromConversion(),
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
    };
  }

  /** A terms or deliveries save, or a conversion or its undo, in the history: the status kept. */
  private record(
    move: ProformaHistoryMove,
    reason: string | null,
    context: ProformaWriteContext,
    invoiceReference: string | null = null,
  ): void {
    this.movesSoFar.push({
      move,
      fromStatus: this.currentStatus,
      toStatus: this.currentStatus,
      by: context.by,
      at: context.at,
      reason,
      approvalDate: null,
      invoiceReference,
    });
  }

  /**
   * The status the user saw, the move from it, then — a step back or a void,
   * `settled` given — no settled obligation it would take out (area 4,
   * §5.7), then no active conversion (area 3).
   */
  private assertMayMove(
    expected: ProformaStatusName,
    move: ProformaMoveName,
    settled: SettledObligations | null = null,
  ): void {
    if (expected !== this.currentStatus) {
      throw new ProformaStatusChanged(this.reference());
    }
    if (!MOVES_FROM[move].includes(this.currentStatus)) {
      throw new ProformaMoveNotAllowed(this.reference());
    }
    if (settled !== null && takesEveryObligationOut(move)) {
      this.assertNoneSettled(this.activeObligations(), settled);
    }
    if (this.heldByConversions(move)) {
      throw new ProformaHasConvertedInvoices(this.reference());
    }
  }

  private activeObligations(): Obligation[] {
    return this.obligationsSoFar.filter((obligation) => obligation.isActive());
  }

  /** The active obligations with an active settlement now (area 4). */
  private settledActive(settled: SettledObligations): Obligation[] {
    return settled.settledAmong(this.activeObligations());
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

  /** A void or step back while a conversion is active (design C6). */
  private heldByConversions(move: ProformaMoveName): boolean {
    return (
      (move === 'void' || move === 'step-back') &&
      this.activeConversions().length > 0
    );
  }

  private moveTo(
    toStatus: ProformaStatusName,
    move: ProformaMoveName,
    reason: string | null,
    approvalDate: CalendarDate | null,
    context: ProformaWriteContext,
    Event: MovedEvent,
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
      ),
    );
  }
}

/**
 * A step back or a void takes every active obligation out (design §5.3) —
 * so it decides on settlements read under the customer lock (area 4, §5.8).
 */
export function takesEveryObligationOut(move: ProformaMoveName): boolean {
  return move === 'step-back' || move === 'void';
}

/** The smaller of two amounts (`Math.min` takes no `bigint`). */
function smallerOf(left: bigint, right: bigint): bigint {
  if (left < right) return left;
  return right;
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

/** Fixed Rials or the percentage as decimal text; `null` for the remainder. */
function amountAsEntered(amount: TermAmount): string | null {
  if (amount.kind === 'fixed') return amount.rials.toString();
  if (amount.kind === 'percentage') return String(amount.percent);
  return null;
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
