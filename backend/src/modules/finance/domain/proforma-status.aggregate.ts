import { AggregateRoot, Identity } from '@framework/domain';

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
import { ProformaChanged } from './exceptions/proforma-changed.exception';
import { ProformaExpired } from './exceptions/proforma-expired.exception';
import { ProformaMoveNotAllowed } from './exceptions/proforma-move-not-allowed.exception';
import { ProformaMoveReasonRequired } from './exceptions/proforma-move-reason-required.exception';
import { ProformaStatusChanged } from './exceptions/proforma-status-changed.exception';
import { SettlementNotEditable } from './exceptions/settlement-not-editable.exception';
import { CalendarDate } from './value/calendar-date.vo';
import { DeliverySchedule } from './value/delivery-schedule';
import {
  Obligation,
  ObligationKind,
  ObligationOutReason,
} from './value/obligation';
import { ProformaFlag, settlementFlags } from './value/proforma-flags';
import { ProformaActor, ProformaMove } from './value/proforma-move';
import {
  PROFORMA_MOVE_NAMES,
  ProformaHistoryMove,
  ProformaMoveName,
  ProformaStatusName,
} from './value/proforma-status-name';
import { ProformaSummary } from './value/proforma-summary';
import { SettlementTerm, TermAmount } from './value/settlement-term';
import {
  ResolvedSettlement,
  resolveSettlement,
  SettlementTerms,
  termDueOn,
} from './value/settlement-terms';

/** A reason's longest, once trimmed. The DTO refuses longer as a 400 first. */
export const PROFORMA_MOVE_REASON_MAX_LENGTH = 500;

/** What a move happens against: the pro-forma as the sales data has it now, who, when. */
export interface ProformaMoveContext {
  readonly proforma: ProformaSummary;
  readonly by: ProformaActor;
  /** The framework clock's now; "today" is its date in Tehran. */
  readonly at: Date;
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
 */
export class ProformaStatus extends AggregateRoot {
  private readonly movesSoFar: ProformaMove[];
  private readonly loadedMoves: number;
  private readonly obligationsSoFar: Obligation[];
  private readonly loadedObligations: number;

  private constructor(
    private currentStatus: ProformaStatusName,
    private currentApprovalDate: CalendarDate | null,
    private statusBefore: ProformaStatusName | null,
    reference: string,
    moves: readonly ProformaMove[],
    private terms: SettlementTerms | null,
    private schedule: DeliverySchedule,
    obligations: readonly Obligation[],
  ) {
    super(Identity.fromString(reference));
    this.movesSoFar = [...moves];
    this.loadedMoves = moves.length;
    this.obligationsSoFar = [...obligations];
    this.loadedObligations = obligations.length;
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

  /** The moves the current status allows, in the contract's order. */
  allowedMoves(): ProformaMoveName[] {
    return PROFORMA_MOVE_NAMES.filter((move) =>
      MOVES_FROM[move].includes(this.currentStatus),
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
    context: ProformaMoveContext,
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
    context: ProformaMoveContext,
  ): void {
    this.assertMayMove(expected, 'step-back');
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
    context: ProformaMoveContext,
  ): void {
    this.assertMayMove(expected, 'void');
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
    context: ProformaMoveContext,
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
    context: ProformaMoveContext,
  ): void {
    this.assertMayMove(expected, 'reopen');
    const given = requiredReason(reason, this.reference());
    // Never null here: void and close set it, and `fromPersistence` refuses
    // a void or closed record without it.
    const back = this.statusBefore!;
    this.statusBefore = null;
    this.moveTo(back, 'reopen', given, null, context, ProformaReopened);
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
    context: ProformaMoveContext,
  ): void {
    const given = this.assertMayChangeSettlement(expectedVersion, reason);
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
    context: ProformaMoveContext,
  ): void {
    const given = this.assertMayChangeSettlement(expectedVersion, reason);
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

  /** The version, the status, then the reason (approved only); the reason to keep. */
  private assertMayChangeSettlement(
    expectedVersion: number,
    reason: string | null,
  ): string | null {
    if (expectedVersion !== this.version()) {
      throw new ProformaChanged(this.reference());
    }
    if (this.currentStatus === 'void' || this.currentStatus === 'closed') {
      throw new SettlementNotEditable(this.reference());
    }
    return this.currentStatus === 'approved'
      ? requiredReason(reason, this.reference())
      : null;
  }

  /** Takes the active obligations `which` picks out of the totals, by this write. */
  private takeOut(
    which: (obligation: Obligation) => boolean,
    outReason: ObligationOutReason,
    context: ProformaMoveContext,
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
   * new schedule changed go out; each comes back, same amount, re-dated
   * from the new date when there is one.
   */
  private redateObligations(
    before: DeliverySchedule,
    context: ProformaMoveContext,
  ): void {
    const terms = this.terms;
    if (terms === null) return;
    const moved = (obligation: Obligation): boolean => {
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
   * A term left no room gets none.
   */
  private deriveMissingObligations(proforma: ProformaSummary): void {
    if (this.currentStatus !== 'approved') return;
    const settlement = this.resolvedSettlement(proforma.finalAmount);
    if (settlement === null || !settlement.complete) return;
    let room = proforma.finalAmount - this.activeObligationsTotal();
    for (const [termPosition, resolved] of settlement.terms.entries()) {
      const covered = this.obligationsSoFar.some(
        (obligation) =>
          obligation.isActive() && obligation.termPosition === termPosition,
      );
      // Never null here: complete terms on an approved pro-forma are all dated.
      if (covered || resolved.dueOn === null) continue;
      const amount = smallerOf(resolved.resolvedAmount, room);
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
   * obligation per term; none active without terms; none active unless
   * approved — or closed, with only firm ones still owed (BRD §4.1).
   */
  private assertObligationsConsistent(): void {
    const active = this.obligationsSoFar.filter((obligation) =>
      obligation.isActive(),
    );
    if (active.length === 0) return;
    const record = `Pro-forma status record ${this.reference()}`;
    const terms = new Set(active.map((obligation) => obligation.termPosition));
    if (terms.size < active.length) {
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
    };
  }

  /** A terms or deliveries save in the history: the status kept. */
  private record(
    move: ProformaHistoryMove,
    reason: string | null,
    context: ProformaMoveContext,
  ): void {
    this.movesSoFar.push({
      move,
      fromStatus: this.currentStatus,
      toStatus: this.currentStatus,
      by: context.by,
      at: context.at,
      reason,
      approvalDate: null,
    });
  }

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

  private moveTo(
    toStatus: ProformaStatusName,
    move: ProformaMoveName,
    reason: string | null,
    approvalDate: CalendarDate | null,
    context: ProformaMoveContext,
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
 * The reason trimmed — required and not blank. Longer than the cap is a plain
 * error (a 500): the DTO refuses it as a 400 before it gets here.
 */
function requiredReason(reason: string | null, reference: string): string {
  const trimmed = reason?.trim() ?? '';
  if (trimmed === '') {
    throw new ProformaMoveReasonRequired(reference);
  }
  if (trimmed.length > PROFORMA_MOVE_REASON_MAX_LENGTH) {
    throw new Error(
      `A reason is at most ${PROFORMA_MOVE_REASON_MAX_LENGTH} characters`,
    );
  }
  return trimmed;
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
