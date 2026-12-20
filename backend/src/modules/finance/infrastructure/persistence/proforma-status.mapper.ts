import { ProformaStatusState } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ProformaMove } from '@finance/domain/value/proforma-move';
import {
  PROFORMA_MOVE_NAMES,
  PROFORMA_STATUS_NAMES,
  ProformaMoveName,
  ProformaStatusName,
} from '@finance/domain/value/proforma-status-name';
import { Prisma } from '@prisma/client';

export type ProformaStatusRecordRow = Prisma.ProformaStatusRecordGetPayload<{
  include: { moves: true };
}>;
export type ProformaStatusMoveRow = Prisma.ProformaStatusMoveGetPayload<object>;

/** A `@db.Date` column holds the day at UTC midnight. */
export function toDateColumn(date: CalendarDate | null): Date | null {
  return date === null ? null : new Date(`${date.asString()}T00:00:00.000Z`);
}

export function fromDateColumn(value: Date | null): CalendarDate | null {
  return value === null
    ? null
    : CalendarDate.fromString(value.toISOString().slice(0, 10));
}

export function statusName(value: string): ProformaStatusName {
  const found = PROFORMA_STATUS_NAMES.find((name) => name === value);
  if (found === undefined) {
    throw new Error(`Not a pro-forma status: ${value}`);
  }
  return found;
}

function moveName(value: string): ProformaMoveName {
  const found = PROFORMA_MOVE_NAMES.find((name) => name === value);
  if (found === undefined) {
    throw new Error(`Not a pro-forma move: ${value}`);
  }
  return found;
}

/** Moves are expected oldest first (by `position`). */
export function toState(row: ProformaStatusRecordRow): ProformaStatusState {
  return {
    reference: row.reference,
    status: statusName(row.status),
    approvalDate: fromDateColumn(row.approvalDate),
    statusBeforeClosing:
      row.statusBeforeClosing === null
        ? null
        : statusName(row.statusBeforeClosing),
    moves: row.moves.map((move) => toMove(move)),
  };
}

function toMove(row: ProformaStatusMoveRow): ProformaMove {
  return {
    move: moveName(row.move),
    fromStatus: statusName(row.fromStatus),
    toStatus: statusName(row.toStatus),
    by: { userId: row.byUserId, name: row.byName },
    at: row.occurredAt,
    reason: row.reason,
    approvalDate: fromDateColumn(row.approvalDate),
  };
}
