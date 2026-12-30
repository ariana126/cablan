import { Identity } from '@framework/domain';

import { ShiftProgram } from '../../domain/shift-program.aggregate';
import { DayShifts } from '../../domain/value/day-shifts.vo';
import { ShiftSpec } from '../../domain/value/shift-spec.vo';
import { WallClockTime } from '../../domain/value/wall-clock-time.vo';

/** One shift as a spec writes it: name, from, to. */
export type ShiftRow = readonly [name: string, from: string, to: string];

export const WORKDAY: readonly ShiftRow[] = [
  ['صبح', '06:00', '18:00'],
  ['شب', '18:00', '06:00'],
];
export const THURSDAY: readonly ShiftRow[] = [
  ['صبح', '06:00', '14:00'],
  ['عصر', '14:00', '22:00'],
  ['شب', '22:00', '06:00'],
];

/**
 * The instant of a Tehran clock time on a day of Dey 1405: 1405/10/12 is
 * Saturday 2027-01-02, and Tehran is at +03:30 all year since 2022. Written
 * without the module's own date arithmetic, so specs check that against it.
 */
export function dey(day: number, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(Date.UTC(2027, 0, day - 10, hours - 3, minutes - 30));
}

export function shiftSpecs(rows: readonly ShiftRow[]): ShiftSpec[] {
  return rows.map(([name, from, to]) =>
    ShiftSpec.fromSnapshot({ name, from, to }),
  );
}

export function correctedShifts(
  date: string,
  dayStart: string,
  rows: readonly ShiftRow[],
): DayShifts {
  return DayShifts.of(shiftSpecs(rows), WallClockTime.fromString(dayStart), {
    date,
  });
}

/** The shifts of each cycle day, days beginning at `dayStart`. */
export function cycleDays(
  dayStart: string,
  days: readonly (readonly ShiftRow[])[],
): DayShifts[] {
  return days.map((rows, index) =>
    DayShifts.of(shiftSpecs(rows), WallClockTime.fromString(dayStart), {
      dayIndex: index + 1,
    }),
  );
}

export function program(options: {
  name: string;
  kind: 'one_time' | 'repeating';
  startsAt: Date;
  dayStart?: string;
  days: readonly (readonly ShiftRow[])[];
}): ShiftProgram {
  return ShiftProgram.define({
    id: Identity.new(),
    name: options.name,
    kind: options.kind,
    startsAt: options.startsAt,
    cycleDays: options.days.length,
    days: cycleDays(options.dayStart ?? '06:00', options.days),
  });
}

/** The design's worked example: repeating, 7 days, from 1405/10/12 06:00. */
export function weeklyProgram(): ShiftProgram {
  return program({
    name: 'برنامه هفتگی',
    kind: 'repeating',
    startsAt: dey(12, '06:00'),
    days: [WORKDAY, WORKDAY, WORKDAY, WORKDAY, WORKDAY, THURSDAY, []],
  });
}

/** The power cut of 1405/10/16, as the design tells it. */
export const POWER_CUT: readonly ShiftRow[] = [
  ['صبح', '06:00', '12:00'],
  ['تعطیل', '12:00', '18:00'],
  ['شب', '18:00', '06:00'],
];
