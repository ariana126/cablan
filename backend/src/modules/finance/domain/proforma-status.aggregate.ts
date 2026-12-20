import { AggregateRoot, Identity } from '@framework/domain';

import { ProformaApproved } from './events/proforma-approved.event';
import { ProformaClosed } from './events/proforma-closed.event';
import { ProformaReopened } from './events/proforma-reopened.event';
import { ProformaStatusMoved } from './events/proforma-status-moved.event';
import { ProformaSteppedBack } from './events/proforma-stepped-back.event';
import { ProformaVoided } from './events/proforma-voided.event';
import { ApprovalDateBeforeProforma } from './exceptions/approval-date-before-proforma.exception';
import { ApprovalDateInFuture } from './exceptions/approval-date-in-future.exception';
import { ProformaExpired } from './exceptions/proforma-expired.exception';
import { ProformaMoveNotAllowed } from './exceptions/proforma-move-not-allowed.exception';
import { ProformaMoveReasonRequired } from './exceptions/proforma-move-reason-required.exception';
import { ProformaStatusChanged } from './exceptions/proforma-status-changed.exception';
import { CalendarDate } from './value/calendar-date.vo';
import { ProformaActor, ProformaMove } from './value/proforma-move';
import {
  PROFORMA_MOVE_NAMES,
  ProformaMoveName,
  ProformaStatusName,
} from './value/proforma-status-name';
import { ProformaSummary } from './value/proforma-summary';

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
}

/**
 * A sales pro-forma's commercial status in Cablan (design §5.1, approach A),
 * keyed by the sales data's reference — it holds nothing else of the
 * pro-forma (D4). A pro-forma nobody has acted on has no record and is
 * `awaiting` (`untouched`); its first move creates one.
 *
 * Every move first checks the status the user saw (`expected`) against the
 * current one, then whether the move is allowed from it, then its reason or
 * approval date — the order the HTTP contract pins. A refused move changes
 * nothing and records nothing. Each move appends to the history and records
 * one event.
 */
export class ProformaStatus extends AggregateRoot {
  private readonly movesSoFar: ProformaMove[];
  private readonly loadedMoves: number;

  private constructor(
    private currentStatus: ProformaStatusName,
    private currentApprovalDate: CalendarDate | null,
    private statusBefore: ProformaStatusName | null,
    reference: string,
    moves: readonly ProformaMove[],
  ) {
    super(Identity.fromString(reference));
    this.movesSoFar = [...moves];
    this.loadedMoves = moves.length;
  }

  static untouched(reference: string): ProformaStatus {
    return new ProformaStatus('awaiting', null, null, reference, []);
  }

  /**
   * A stored record, refused loudly (a plain `Error`, so a 500) when it
   * breaks what the moves guarantee: a void or closed one remembers the
   * status before it — `approved` for a closed one — and an approved one has
   * its approval date. Reopening must never have to guess.
   */
  static fromPersistence(state: ProformaStatusState): ProformaStatus {
    assertConsistent(state);
    return new ProformaStatus(
      state.status,
      state.approvalDate,
      state.statusBeforeClosing,
      state.reference,
      state.moves,
    );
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
  }

  /** Back to awaiting, with a reason; the approval date is cleared. */
  stepBack(
    expected: ProformaStatusName,
    reason: string | null,
    context: ProformaMoveContext,
  ): void {
    this.assertMayMove(expected, 'step-back');
    const given = requiredReason(reason, this.reference());
    this.currentApprovalDate = null;
    this.moveTo(
      'awaiting',
      'step-back',
      given,
      null,
      context,
      ProformaSteppedBack,
    );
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
    this.statusBefore = this.currentStatus;
    this.moveTo('void', 'void', given, null, context, ProformaVoided);
  }

  /** Closes an approved pro-forma, with a reason. */
  close(
    expected: ProformaStatusName,
    reason: string | null,
    context: ProformaMoveContext,
  ): void {
    this.assertMayMove(expected, 'close');
    const given = requiredReason(reason, this.reference());
    this.statusBefore = this.currentStatus;
    this.moveTo('closed', 'close', given, null, context, ProformaClosed);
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
}
