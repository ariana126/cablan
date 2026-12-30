import { AggregateRoot, Identity } from '@framework/domain';

import { ShiftDayCorrected } from './events/shift-day-corrected.event';
import { plusTehranDays } from './tehran-time';
import { DayShifts } from './value/day-shifts.vo';
import { ShiftReading, snapshotOf } from './value/shift-reading';
import { WallClockTime } from './value/wall-clock-time.vo';

/** The day's shifts, and when the day ends: early, where it is cut. */
export interface CorrectedDay {
  readonly dayEndsAt: Date;
  readonly shifts: DayShifts;
}

/** How the day read until now: the calendar's `segmentsOf(day)`. */
export interface ReadingBefore {
  readonly before: readonly ShiftReading[];
}

export interface ShiftDayCorrectionState extends CorrectedDay {
  readonly id: Identity;
  readonly dayStartsAt: Date;
  /** The Tehran Jalali date of `dayStartsAt`, `1405/10/16`. */
  readonly date: string;
}

/**
 * What the shifts of one shift day really were («اصلاح شیفت های روز»). It
 * covers exactly the day it corrected and belongs to no program: it stands
 * when the program that made the day, or cut it, is cancelled.
 */
export class ShiftDayCorrection extends AggregateRoot {
  private _day: CorrectedDay;

  private constructor(
    id: Identity,
    private readonly _dayStartsAt: Date,
    private readonly _date: string,
    day: CorrectedDay,
  ) {
    super(id);
    this._day = this.validated(day);
  }

  public static correct({
    before,
    ...state
  }: ShiftDayCorrectionState & ReadingBefore): ShiftDayCorrection {
    const correction = ShiftDayCorrection.fromPersistence(state);
    correction.recordCorrected(before);
    return correction;
  }

  /** Rehydrates from storage; records no event. */
  public static fromPersistence({
    id,
    dayStartsAt,
    dayEndsAt,
    date,
    shifts,
  }: ShiftDayCorrectionState): ShiftDayCorrection {
    return new ShiftDayCorrection(id, dayStartsAt, date, { dayEndsAt, shifts });
  }

  /**
   * Corrects the same day again. The day may meanwhile end elsewhere, since a
   * program can have been put inside it.
   */
  public replace({
    before,
    dayEndsAt,
    shifts,
  }: CorrectedDay & ReadingBefore): void {
    const previous = this._day;
    this._day = this.validated({ dayEndsAt, shifts });
    if (
      dayEndsAt.getTime() !== previous.dayEndsAt.getTime() ||
      !shifts.hasSameShiftsAs(previous.shifts)
    ) {
      this.recordCorrected(before);
    }
  }

  public dayStartsAt(): Date {
    return this._dayStartsAt;
  }

  public dayEndsAt(): Date {
    return this._day.dayEndsAt;
  }

  public date(): string {
    return this._date;
  }

  public shifts(): DayShifts {
    return this._day.shifts;
  }

  private recordCorrected(before: readonly ShiftReading[]): void {
    this.recordThat(
      new ShiftDayCorrected(
        this.id.asString(),
        this._date,
        before.map((reading) => snapshotOf(reading)),
        this._day.shifts.readUntil(
          WallClockTime.inTehranOf(this._day.dayEndsAt),
        ),
      ),
    );
  }

  private validated({ dayEndsAt, shifts }: CorrectedDay): CorrectedDay {
    if (
      dayEndsAt <= this._dayStartsAt ||
      dayEndsAt > plusTehranDays(this._dayStartsAt, 1)
    ) {
      throw new Error('A corrected day lasts more than nothing, up to one day');
    }
    const dayStart = WallClockTime.inTehranOf(this._dayStartsAt);
    if (!shifts.beginsAt(dayStart)) {
      throw new Error(`The corrected day must begin at ${dayStart.asString()}`);
    }
    shifts.assertEndBy(WallClockTime.inTehranOf(dayEndsAt));
    return { dayEndsAt, shifts };
  }
}
