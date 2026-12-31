import { Identity } from '@framework/domain';

import { ShiftDayCorrection } from '../shift-day-correction.aggregate';
import { ProgramDay, ShiftProgram } from '../shift-program.aggregate';
import {
  atTehranMinute,
  plusTehranDays,
  tehranClock,
  tehranJalaliDate,
  tehranMidnightOf,
} from '../tehran-time';
import { DayShifts } from '../value/day-shifts.vo';
import { ShiftReading } from '../value/shift-reading';
import { WallClockTime } from '../value/wall-clock-time.vo';

/**
 * A day of the calendar («روز شیفت»). It is shorter than 24 hours where a
 * program starts or ends in the middle of another's day, and then two days can
 * start on one date.
 */
export interface ShiftDay {
  /** The Tehran Jalali date of `startsAt`, `1405/10/16`. */
  readonly date: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  /** `null` for a corrected day whose program was cancelled, with no other. */
  readonly programId: string | null;
  readonly programName: string | null;
  readonly corrected: boolean;
}

/** A shift or a closed stretch of a day, clipped to that day. */
export interface Segment extends ShiftReading {
  readonly startsAt: Date;
  readonly endsAt: Date;
  /** A gap no shift covers; `false` for an explicit «تعطیل» shift. */
  readonly closedGap: boolean;
}

export type ShiftProgramStatus = 'not_started' | 'running' | 'ended';

/** What decides an instant's shifts, with its own day around that instant. */
interface Ruling extends ProgramDay {
  readonly by: ShiftProgram | ShiftDayCorrection;
}

/**
 * The factory's shifts at any instant, worked out from every program and every
 * day correction.
 *
 * - The program with the latest start rules, among those in their run. An
 *   earlier repeating one keeps counting its days underneath, and rules again
 *   once a one-time program is over.
 * - Inside the day it corrected a correction rules over the programs, except
 *   from the start of a program that begins strictly inside that day.
 * - A day ends where another ruling takes over, and what is left of a day when
 *   its ruling comes back is a day of its own. So days follow one another with
 *   no overlap and no hole.
 */
export class ShiftCalendar {
  /** Every instant where the ruling may pass from one to another, in order. */
  private readonly turningPoints: readonly Date[];

  /** `programs` in the order they were defined. */
  constructor(
    private readonly programs: readonly ShiftProgram[],
    private readonly corrections: readonly ShiftDayCorrection[],
  ) {
    this.turningPoints = [
      ...programs.flatMap((program) => [program.startsAt(), program.endsAt()]),
      ...corrections.flatMap((correction) => [
        correction.dayStartsAt(),
        correction.dayEndsAt(),
      ]),
    ]
      .filter((instant) => instant !== null)
      .toSorted((a, b) => a.getTime() - b.getTime());
  }

  /** The calendar as if this program did not exist. */
  without(programId: Identity): ShiftCalendar {
    return new ShiftCalendar(
      this.programs.filter((program) => !program.id.equals(programId)),
      this.corrections,
    );
  }

  /** The calendar with these shifts on one of its days, corrected or not yet. */
  withDayCorrected(day: ShiftDay, shifts: DayShifts): ShiftCalendar {
    const correction = ShiftDayCorrection.fromPersistence({
      id: Identity.new(),
      dayStartsAt: day.startsAt,
      dayEndsAt: day.endsAt,
      date: day.date,
      shifts,
    });
    return new ShiftCalendar(this.programs, [
      ...this.corrections.filter(
        (other) => other.dayStartsAt().getTime() !== day.startsAt.getTime(),
      ),
      correction,
    ]);
  }

  /**
   * Where a program of this calendar stands. A repeating one runs until a later
   * repeating one starts, also underneath a one-time program.
   */
  statusOf(program: ShiftProgram, now: Date): ShiftProgramStatus {
    if (now < program.startsAt()) return 'not_started';
    const latestRepeating = this.programs
      .filter((other) => !other.isOneTime() && other.covers(now))
      .toSorted(byPrecedence)
      .at(-1);
    const runs = program.isOneTime()
      ? program.covers(now)
      : program === latestRepeating;
    return runs ? 'running' : 'ended';
  }

  /** The program in effect, corrections aside. */
  programAt(instant: Date): ShiftProgram | null {
    return (
      this.programs
        .filter((program) => program.covers(instant))
        .toSorted(byPrecedence)
        .at(-1) ?? null
    );
  }

  /** The day that contains `instant`; `null` where nothing covers it. */
  dayAt(instant: Date): ShiftDay | null {
    const ruling = this.rulingAt(instant);
    if (ruling === null) return null;

    const points = [
      ruling.startsAt,
      ...this.turningPoints.filter(
        (point) => point > ruling.startsAt && point < ruling.endsAt,
      ),
    ];
    const ruledByAnother = (point: Date) =>
      this.rulingAt(point)?.by !== ruling.by;
    const lastOfAnother = points.findLastIndex(
      (point) => point <= instant && ruledByAnother(point),
    );
    const startsAt = points[lastOfAnother + 1];
    const endsAt =
      points.find((point) => point > instant && ruledByAnother(point)) ??
      ruling.endsAt;

    const program = this.programAt(startsAt);
    return {
      date: tehranJalaliDate(startsAt),
      startsAt,
      endsAt,
      programId: program?.id.asString() ?? null,
      programName: program?.name() ?? null,
      corrected: ruling.by instanceof ShiftDayCorrection,
    };
  }

  /** The whole of one of this calendar's days, in order, gaps as «تعطیل». */
  segmentsOf(day: ShiftDay): Segment[] {
    const ruling = this.rulingAt(day.startsAt);
    if (ruling === null) {
      throw new Error(`No shift day starts at ${day.startsAt.toISOString()}`);
    }
    const dayStart = WallClockTime.inTehranOf(ruling.startsAt);
    const instantOf = (minute: number) =>
      atTehranMinute(ruling.startsAt, dayStart.minutesSinceMidnight() + minute);
    return ruling.shifts
      .spans()
      .map(({ name, from, to, closedGap }) => ({
        name,
        startsAt: latest(instantOf(from), day.startsAt),
        endsAt: earliest(instantOf(to), day.endsAt),
        closedGap,
      }))
      .filter(({ startsAt, endsAt }) => startsAt < endsAt)
      .map((segment) => ({
        ...segment,
        from: tehranClock(segment.startsAt),
        to: tehranClock(segment.endsAt),
      }));
  }

  /**
   * Whether these are the shifts the day has now, as far as it lasts. A gap is
   * no shift, so an explicit «تعطیل» in its place is a difference.
   */
  hasShifts(day: ShiftDay, shifts: DayShifts): boolean {
    const own = this.segmentsOf(day).filter(({ closedGap }) => !closedGap);
    const given = shifts.toSnapshot();
    return (
      own.length === given.length &&
      own.every(
        ({ name, from, to }, index) =>
          name.asString() === given[index].name &&
          from === given[index].from &&
          to === given[index].to,
      )
    );
  }

  /** The shift or closed stretch that contains `instant`, if any. */
  segmentAt(instant: Date): Segment | null {
    const day = this.dayAt(instant);
    if (day === null) return null;
    return (
      this.segmentsOf(day).find(
        ({ startsAt, endsAt }) => startsAt <= instant && instant < endsAt,
      ) ?? null
    );
  }

  /** The days that start on these Jalali dates (`1405/10/16`), both included. */
  daysBetween(fromJalaliDate: string, toJalaliDate: string): ShiftDay[] {
    const from = tehranMidnightOf(fromJalaliDate);
    const until = plusTehranDays(tehranMidnightOf(toJalaliDate), 1);
    const days: ShiftDay[] = [];
    for (const day of this.daysFrom(from)) {
      if (day.startsAt >= until) break;
      if (day.startsAt >= from) days.push(day);
    }
    return days;
  }

  /** `day` and the `count` days before it, in order, skipping holes. */
  daysThrough(day: ShiftDay, count: number): ShiftDay[] {
    const days = [day];
    let cursor: Date | undefined = day.startsAt;
    while (cursor !== undefined && days.length <= count) {
      const until: Date = cursor;
      const before = this.dayAt(new Date(until.getTime() - 1));
      if (before !== null) days.unshift(before);
      cursor =
        before?.startsAt ??
        this.turningPoints.findLast((point) => point < until);
    }
    return days;
  }

  /**
   * The ends of the segment that contains `fromInstant` and of those after it,
   * `count` in all, or fewer where the calendar stops.
   */
  segmentEnds(fromInstant: Date, count: number): Date[] {
    const ends: Date[] = [];
    for (const day of this.daysFrom(fromInstant)) {
      for (const { endsAt } of this.segmentsOf(day)) {
        if (ends.length >= count) return ends;
        if (endsAt > fromInstant) ends.push(endsAt);
      }
    }
    return ends;
  }

  /**
   * Whether a new program may start at `startsAt`: not in the past, not before
   * the current segment ends, and never in the middle of a segment, unless no
   * program covers that instant. For a program being edited, ask the calendar
   * `without()` it.
   */
  canProgramStartAt(startsAt: Date, now: Date): boolean {
    const current = this.segmentAt(now);
    if (startsAt < now || (current !== null && startsAt < current.endsAt)) {
      return false;
    }
    return (
      this.programAt(startsAt) === null ||
      this.segmentAt(startsAt)?.startsAt.getTime() === startsAt.getTime()
    );
  }

  /** Every day from the one that contains `instant` on, skipping holes. */
  private *daysFrom(instant: Date): Generator<ShiftDay> {
    let cursor: Date | undefined = instant;
    while (cursor !== undefined) {
      const day = this.dayAt(cursor);
      if (day === null) {
        const hole: Date = cursor;
        cursor = this.turningPoints.find((point) => point > hole);
      } else {
        yield day;
        cursor = day.endsAt;
      }
    }
  }

  private rulingAt(instant: Date): Ruling | null {
    const correction = this.correctionAt(instant);
    if (correction !== null) {
      return {
        by: correction,
        startsAt: correction.dayStartsAt(),
        endsAt: correction.dayEndsAt(),
        shifts: correction.shifts(),
      };
    }
    const program = this.programAt(instant);
    return program && { by: program, ...program.dayAt(instant) };
  }

  /**
   * The correction in force. Two can overlap once a program that cut a
   * corrected day is cancelled; the one whose day starts later then wins, as
   * that program did.
   */
  private correctionAt(instant: Date): ShiftDayCorrection | null {
    return (
      this.corrections
        .filter(
          (correction) =>
            correction.dayStartsAt() <= instant &&
            instant < correction.dayEndsAt() &&
            !this.programs.some(
              (program) =>
                program.startsAt() > correction.dayStartsAt() &&
                program.startsAt() <= instant,
            ),
        )
        .toSorted(
          (a, b) => a.dayStartsAt().getTime() - b.dayStartsAt().getTime(),
        )
        .at(-1) ?? null
    );
  }
}

/**
 * The one that rules comes last: the latest start, then a one-time program
 * over a repeating one. The sort is stable, so of two alike it is the one
 * defined later.
 */
function byPrecedence(a: ShiftProgram, b: ShiftProgram): number {
  return (
    a.startsAt().getTime() - b.startsAt().getTime() ||
    Number(a.isOneTime()) - Number(b.isOneTime())
  );
}

function latest(a: Date, b: Date): Date {
  return a > b ? a : b;
}

function earliest(a: Date, b: Date): Date {
  return a < b ? a : b;
}
