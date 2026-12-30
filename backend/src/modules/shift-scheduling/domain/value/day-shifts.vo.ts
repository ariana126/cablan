import { ValueObject } from '@framework/domain';

import { ShiftSnapshot } from '../events/shift.snapshot';
import { ShiftOutsideDay } from '../exceptions/shift-outside-day.exception';
import { ShiftsOverlap } from '../exceptions/shifts-overlap.exception';
import { ShiftDayReference } from './shift-day-reference';
import { ShiftName } from './shift-name.vo';
import { snapshotOf } from './shift-reading';
import { ShiftSpec } from './shift-spec.vo';
import { MINUTES_PER_DAY, WallClockTime } from './wall-clock-time.vo';

/** A stretch of a day, in minutes from the day's start. */
export interface DaySpan {
  readonly name: ShiftName;
  readonly from: number;
  readonly to: number;
  /** A gap no shift covers, as opposed to an explicit «تعطیل» shift. */
  readonly closedGap: boolean;
}

/**
 * The shifts of one day that begins at `dayStart` and lasts until the clock
 * reads that again: in order, inside the day, and not overlapping. A shift may
 * cross midnight, but not the end of its day.
 */
export class DayShifts extends ValueObject {
  private constructor(
    private readonly specs: readonly ShiftSpec[],
    private readonly dayStart: WallClockTime,
    private readonly where: ShiftDayReference,
  ) {
    super();
  }

  /** `where` names the day in a refusal; a `dayIndex` counts from 1. */
  static of(
    specs: readonly ShiftSpec[],
    dayStart: WallClockTime,
    where: ShiftDayReference,
  ): DayShifts {
    const ordered = specs.toSorted(
      (a, b) => a.from.minutesSince(dayStart) - b.from.minutesSince(dayStart),
    );
    const dayShifts = new DayShifts(ordered, dayStart, where);
    dayShifts.assertEndBy(dayStart);
    dayShifts.assertNoOverlap();
    return dayShifts;
  }

  /** Refuses a shift that runs past `dayEnd`, where a cut day ends early. */
  assertEndBy(dayEnd: WallClockTime): void {
    const dayLength = this.minutesUntil(dayEnd);
    for (const { name, from, to } of this.shiftSpans()) {
      if (from >= to || to > dayLength) {
        throw ShiftOutsideDay.of(this.where, name.asString());
      }
    }
  }

  beginsAt(dayStart: WallClockTime): boolean {
    return this.dayStart.equals(dayStart);
  }

  hasSameShiftsAs(other: DayShifts): boolean {
    return (
      this.specs.length === other.specs.length &&
      this.specs.every((spec, index) => spec.equals(other.specs[index]))
    );
  }

  /** The whole day, its gaps filled with «تعطیل»: no hole, no overlap. */
  spans(): DaySpan[] {
    const spans: DaySpan[] = [];
    let covered = 0;
    const closeUntil = (minute: number) => {
      if (minute > covered) {
        spans.push({
          name: ShiftName.closed(),
          from: covered,
          to: minute,
          closedGap: true,
        });
      }
    };
    for (const shift of this.shiftSpans()) {
      closeUntil(shift.from);
      spans.push(shift);
      covered = shift.to;
    }
    closeUntil(MINUTES_PER_DAY);
    return spans;
  }

  /** How the day reads when it ends at `dayEnd`, gaps included. */
  readUntil(dayEnd: WallClockTime): ShiftSnapshot[] {
    const dayLength = this.minutesUntil(dayEnd);
    return this.spans()
      .filter(({ from }) => from < dayLength)
      .map(({ name, from, to }) => ({
        name: name.asString(),
        from: this.clockAt(from),
        to: this.clockAt(Math.min(to, dayLength)),
      }));
  }

  /** The shifts as given, without the gaps: what is stored. */
  toSnapshot(): ShiftSnapshot[] {
    return this.specs.map(({ name, from, to }) =>
      snapshotOf({ name, from: from.asString(), to: to.asString() }),
    );
  }

  private assertNoOverlap(): void {
    const spans = this.shiftSpans();
    for (const [index, span] of spans.slice(1).entries()) {
      const previous = spans[index];
      if (span.from < previous.to) {
        throw ShiftsOverlap.of(
          this.where,
          previous.name.asString(),
          span.name.asString(),
        );
      }
    }
  }

  private shiftSpans(): DaySpan[] {
    return this.specs.map(({ name, from, to }) => ({
      name,
      from: from.minutesSince(this.dayStart),
      to: this.minutesUntil(to),
      closedGap: false,
    }));
  }

  /** Until an end: the day's own start time, read as an end, is 24 hours on. */
  private minutesUntil(end: WallClockTime): number {
    return end.minutesSince(this.dayStart) || MINUTES_PER_DAY;
  }

  private clockAt(minute: number): string {
    return this.dayStart.plusMinutes(minute).asString();
  }
}
