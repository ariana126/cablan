import {
  ShiftProgramDetails,
  ShiftProgramKind,
} from '@shift-scheduling/domain/shift-program.aggregate';
import { DayShifts } from '@shift-scheduling/domain/value/day-shifts.vo';
import { ShiftSpec } from '@shift-scheduling/domain/value/shift-spec.vo';
import { WallClockTime } from '@shift-scheduling/domain/value/wall-clock-time.vo';

/** A program as a planner writes it, its days not yet checked. */
export interface PlannedShiftProgram {
  readonly name: string;
  readonly kind: ShiftProgramKind;
  readonly startsAt: Date;
  readonly cycleDays: number;
  /** The shifts of each cycle day, in any order. */
  readonly days: readonly (readonly ShiftSpec[])[];
}

/** Refuses a day whose shifts overlap or run past its end. */
export function detailsOf(planned: PlannedShiftProgram): ShiftProgramDetails {
  const dayStart = WallClockTime.inTehranOf(planned.startsAt);
  return {
    ...planned,
    days: planned.days.map((shifts, index) =>
      DayShifts.of(shifts, dayStart, { dayIndex: index + 1 }),
    ),
  };
}
