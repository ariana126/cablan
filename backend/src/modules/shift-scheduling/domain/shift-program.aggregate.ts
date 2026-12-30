import { AggregateRoot, Identity, toAsciiDigits } from '@framework/domain';

import { ShiftProgramSnapshot } from './events/shift-program.snapshot';
import { ShiftProgramCancelled } from './events/shift-program-cancelled.event';
import { ShiftProgramDefined } from './events/shift-program-defined.event';
import {
  ShiftProgramEdited,
  ShiftProgramFieldChange,
} from './events/shift-program-edited.event';
import { ShiftProgramAlreadyStarted } from './exceptions/shift-program-already-started.exception';
import { plusTehranDays, tehranCalendarDaysBetween } from './tehran-time';
import { DayShifts } from './value/day-shifts.vo';
import { WallClockTime } from './value/wall-clock-time.vo';

export type ShiftProgramKind = 'one_time' | 'repeating';

export interface ShiftProgramDetails {
  readonly name: string;
  readonly kind: ShiftProgramKind;
  /** On a whole minute. Every day of the program begins at its clock time. */
  readonly startsAt: Date;
  readonly cycleDays: number;
  /** One per cycle day, each beginning at the clock time of `startsAt`. */
  readonly days: readonly DayShifts[];
}

/** One day of a program, as if no other program or correction touched it. */
export interface ProgramDay {
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly shifts: DayShifts;
}

const MAX_NAME_LENGTH = 100;
const MAX_CYCLE_DAYS = 366;
const MS_PER_MINUTE = 60_000;

/**
 * A named cycle of days («برنامه شیفت») from a given instant: run once, or
 * repeated until a later program takes over, which `ShiftCalendar` decides.
 * Once started it never changes; the past is corrected day by day instead.
 */
export class ShiftProgram extends AggregateRoot {
  private _details: ShiftProgramDetails;
  private _endsAt: Date | null;

  private constructor(id: Identity, details: ShiftProgramDetails) {
    super(id);
    this.setDetails(details);
  }

  public static define({
    id,
    ...details
  }: ShiftProgramDetails & { readonly id: Identity }): ShiftProgram {
    const program = new ShiftProgram(id, details);
    program.recordThat(
      new ShiftProgramDefined(id.asString(), program.toSnapshot()),
    );
    return program;
  }

  /** Rehydrates from storage; records no event. */
  public static fromPersistence({
    id,
    ...details
  }: ShiftProgramDetails & { readonly id: Identity }): ShiftProgram {
    return new ShiftProgram(id, details);
  }

  /**
   * Replaces every detail. Whether the program may start at the new instant is
   * the calendar's to say, before this.
   */
  public edit(details: ShiftProgramDetails, now: Date): void {
    this.assertNotStarted(now);
    const previous = this._details;
    const previousSnapshot = this.toSnapshot();
    this.setDetails(details);

    const changes = this.changesSince(previous, previousSnapshot);
    if (changes.length > 0) {
      this.recordThat(
        new ShiftProgramEdited(this.id.asString(), this.name(), changes),
      );
    }
  }

  /** It never ran, so the repository's `delete()` removes it. */
  public cancel(now: Date): void {
    this.assertNotStarted(now);
    this.recordThat(
      new ShiftProgramCancelled(this.id.asString(), this.toSnapshot()),
    );
  }

  public assertNotStarted(now: Date): void {
    if (now >= this._details.startsAt) {
      throw ShiftProgramAlreadyStarted.withId(this.id.asString());
    }
  }

  public name(): string {
    return this._details.name;
  }

  public startsAt(): Date {
    return this._details.startsAt;
  }

  public isOneTime(): boolean {
    return this._details.kind === 'one_time';
  }

  /** When a one-time program is over; `null` for a repeating one. */
  public endsAt(): Date | null {
    return this._endsAt;
  }

  /** Whether `instant` is within its run, other programs aside. */
  public covers(instant: Date): boolean {
    return (
      instant >= this._details.startsAt &&
      (this._endsAt === null || instant < this._endsAt)
    );
  }

  /** Its day that contains `instant`, which it must cover. */
  public dayAt(instant: Date): ProgramDay {
    if (!this.covers(instant)) {
      throw new Error(
        `Shift program ${this.id.asString()} does not cover ${instant.toISOString()}`,
      );
    }
    const { startsAt, cycleDays, days } = this._details;
    const calendarDays = tehranCalendarDaysBetween(startsAt, instant);
    const daysSinceStart =
      plusTehranDays(startsAt, calendarDays) <= instant
        ? calendarDays
        : calendarDays - 1;
    return {
      startsAt: plusTehranDays(startsAt, daysSinceStart),
      endsAt: plusTehranDays(startsAt, daysSinceStart + 1),
      shifts: days[daysSinceStart % cycleDays],
    };
  }

  public details(): ShiftProgramDetails {
    return this._details;
  }

  public toSnapshot(): ShiftProgramSnapshot {
    return {
      ...this._details,
      days: this._details.days.map((day) => day.toSnapshot()),
    };
  }

  /** The end is worked out here once: the calendar asks for it at every turn. */
  private setDetails(details: ShiftProgramDetails): void {
    this._details = ShiftProgram.validated(details);
    const { startsAt, cycleDays } = this._details;
    this._endsAt = this.isOneTime()
      ? plusTehranDays(startsAt, cycleDays)
      : null;
  }

  private changesSince(
    previous: ShiftProgramDetails,
    previousSnapshot: ShiftProgramSnapshot,
  ): ShiftProgramFieldChange[] {
    const current = this._details;
    const snapshot = this.toSnapshot();
    const changes: ShiftProgramFieldChange[] = [];
    if (current.name !== previous.name) {
      changes.push({
        field: 'name',
        previousValue: previous.name,
        newValue: current.name,
      });
    }
    if (current.kind !== previous.kind) {
      changes.push({
        field: 'kind',
        previousValue: previous.kind,
        newValue: current.kind,
      });
    }
    if (current.startsAt.getTime() !== previous.startsAt.getTime()) {
      changes.push({
        field: 'startsAt',
        previousValue: previous.startsAt,
        newValue: current.startsAt,
      });
    }
    if (current.cycleDays !== previous.cycleDays) {
      changes.push({
        field: 'cycleDays',
        previousValue: previous.cycleDays,
        newValue: current.cycleDays,
      });
    }
    if (
      current.days.length !== previous.days.length ||
      current.days.some((day, i) => !day.hasSameShiftsAs(previous.days[i]))
    ) {
      changes.push({
        field: 'days',
        previousValue: previousSnapshot.days,
        newValue: snapshot.days,
      });
    }
    return changes;
  }

  private static validated(details: ShiftProgramDetails): ShiftProgramDetails {
    const { kind, startsAt, cycleDays, days } = details;
    const name = toAsciiDigits(details.name.trim());
    if (!name || name.length > MAX_NAME_LENGTH) {
      throw new Error(
        `Shift program name must be 1 to ${MAX_NAME_LENGTH} characters`,
      );
    }
    if (startsAt.getTime() % MS_PER_MINUTE !== 0) {
      throw new Error('A shift program must start on a whole minute');
    }
    if (
      !Number.isInteger(cycleDays) ||
      cycleDays < 1 ||
      cycleDays > MAX_CYCLE_DAYS
    ) {
      throw new Error(`A shift program has 1 to ${MAX_CYCLE_DAYS} cycle days`);
    }
    if (days.length !== cycleDays) {
      throw new Error(
        `A shift program of ${cycleDays} cycle days needs the shifts of each, not of ${days.length}`,
      );
    }
    const dayStart = WallClockTime.inTehranOf(startsAt);
    if (!days.every((day) => day.beginsAt(dayStart))) {
      throw new Error(
        `Every day of the shift program must begin at ${dayStart.asString()}`,
      );
    }
    return { name, kind, startsAt, cycleDays, days: [...days] };
  }
}
