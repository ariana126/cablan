import { Prisma } from '@prisma/client';
import { ShiftSnapshot } from '@shift-scheduling/domain/events/shift.snapshot';
import { DayShifts } from '@shift-scheduling/domain/value/day-shifts.vo';
import { ShiftDayReference } from '@shift-scheduling/domain/value/shift-day-reference';
import { ShiftSpec } from '@shift-scheduling/domain/value/shift-spec.vo';
import { WallClockTime } from '@shift-scheduling/domain/value/wall-clock-time.vo';

/** A day's shifts from their JSON, the day beginning when `dayStartsAt` does. */
export function storedDayShifts(
  shifts: readonly ShiftSnapshot[],
  dayStartsAt: Date,
  where: ShiftDayReference,
): DayShifts {
  return DayShifts.of(
    shifts.map((shift) => ShiftSpec.fromSnapshot(shift)),
    WallClockTime.inTehranOf(dayStartsAt),
    where,
  );
}

export function asJsonColumn(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}
