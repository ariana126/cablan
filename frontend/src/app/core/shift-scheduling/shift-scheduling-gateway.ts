import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import {
  ShiftCalendarControllerDays200Item,
  ShiftProgramControllerList200Item,
} from '../../api/model';
import { ShiftCalendarService } from '../../api/shift-calendar/shift-calendar.service';
import { ShiftProgramsService } from '../../api/shift-programs/shift-programs.service';
import { toIsoCalendarDate } from '../date/calendar-date';
import { tehranWallClock } from '../date/tehran-wall-clock';

/** `one_time` runs its cycle once, `repeating` until a later repeating program starts. */
export type AppShiftProgramKind = 'one_time' | 'repeating';
export type AppShiftProgramStatus = 'not_started' | 'running' | 'ended';

/** One shift: «صبح», «عصر», «شب», «تعطیل» or a name of its own, and `HH:mm` on Tehran's clock. */
export interface AppShift {
  readonly name: string;
  readonly from: string;
  readonly to: string;
}

export interface AppCycleDay {
  /** None for a closed day. */
  readonly shifts: readonly AppShift[];
}

/** What a program is defined by, sent whole by an edit too. `days` has `cycleDays` items. */
export interface ShiftProgramDetails {
  readonly name: string;
  readonly kind: AppShiftProgramKind;
  /** An ISO instant; every day of the program begins at its clock time in Tehran. */
  readonly startsAt: string;
  readonly cycleDays: number;
  readonly days: readonly AppCycleDay[];
}

export interface AppShiftProgram extends ShiftProgramDetails {
  readonly id: string;
  readonly status: AppShiftProgramStatus;
}

/** A shift, or a closed gap, of one real day. */
export interface AppShiftSegment extends AppShift {
  readonly startsAt: string;
  readonly endsAt: string;
  /** A «تعطیل» nobody wrote: the time no shift of the day covers. */
  readonly closedGap: boolean;
}

/**
 * One real day of the calendar, its segments covering it in order. It lasts from its program's hour
 * to the same hour the next day, unless another program cuts it: two can then start on one date, so
 * a day is known by `startsAt`.
 */
export interface AppShiftDay {
  /** The Tehran date it starts on, Jalali with Latin digits. */
  readonly date: string;
  readonly startsAt: string;
  readonly endsAt: string;
  /** `null` for a corrected day no program covers any more. */
  readonly programName: string | null;
  readonly corrected: boolean;
  readonly segments: readonly AppShiftSegment[];
}

/** One shift of one day: the day's Jalali date, `1405/10/16` in Latin digits, and the shift's name. */
export interface AppShiftRef {
  readonly date: string;
  readonly name: string;
}

/** A time asked for by name. Only the server knows which shifts it means, by its own clock. */
export type AppShiftPreset =
  'current' | 'previous' | 'previous-day' | 'previous-week' | 'previous-month';

/** The segment running now, and the date of its day. */
export interface AppCurrentShift extends AppShift {
  readonly date: string;
  readonly startsAt: string;
  readonly endsAt: string;
}

/** Tehran dates as `YYYY-MM-DD`, both included; the API takes 62 at most. */
export interface ShiftDaysQuery {
  readonly from: string;
  readonly to: string;
  /** Reads the calendar as if this program did not exist: what its edited start is checked against. */
  readonly withoutProgramId?: string;
}

/** The factory's shift programs and the calendar they make. */
@Injectable({ providedIn: 'root' })
export class ShiftSchedulingGateway {
  private readonly programsApi = inject(ShiftProgramsService);
  private readonly calendarApi = inject(ShiftCalendarService);

  /** In the order they were defined. */
  programs(): Observable<AppShiftProgram[]> {
    return this.programsApi
      .shiftProgramControllerList()
      .pipe(map((programs) => programs.map(toAppShiftProgram)));
  }

  define(details: ShiftProgramDetails): Observable<void> {
    return this.programsApi
      .shiftProgramControllerDefine(toShiftProgramDto(details))
      .pipe(map(() => undefined));
  }

  edit(id: string, details: ShiftProgramDetails): Observable<void> {
    return this.programsApi.shiftProgramControllerEdit(id, toShiftProgramDto(details));
  }

  cancel(id: string): Observable<void> {
    return this.programsApi.shiftProgramControllerCancel(id);
  }

  days(query: ShiftDaysQuery): Observable<AppShiftDay[]> {
    return this.calendarApi
      .shiftCalendarControllerDays(query)
      .pipe(map((days) => days.map(toAppShiftDay)));
  }

  /** `null` while no program covers now. */
  currentShift(): Observable<AppCurrentShift | null> {
    return this.calendarApi.shiftCalendarControllerCurrent();
  }

  /** The shifts a preset means now, in time order; none where no program covers now. */
  recentShifts(preset: AppShiftPreset): Observable<AppShiftRef[]> {
    return this.calendarApi.shiftCalendarControllerRecentShifts({ preset });
  }

  /** Replaces the shifts of the day that starts at `dayStartsAt`. */
  correctDay(dayStartsAt: string, shifts: readonly AppShift[]): Observable<void> {
    return this.calendarApi.shiftCalendarControllerCorrect(
      toIsoCalendarDate(tehranWallClock(dayStartsAt)),
      { shifts: shifts.map(toShift), startsAt: dayStartsAt },
    );
  }
}

const toShift = ({ name, from, to }: AppShift): AppShift => ({ name, from, to });

const toShiftProgramDto = ({ name, kind, startsAt, cycleDays, days }: ShiftProgramDetails) => ({
  name,
  kind,
  startsAt,
  cycleDays,
  days: days.map(({ shifts }) => ({ shifts: shifts.map(toShift) })),
});

const toAppShiftProgram = (program: ShiftProgramControllerList200Item): AppShiftProgram => ({
  id: program.id,
  status: program.status,
  ...toShiftProgramDto(program),
});

const toAppShiftDay = (day: ShiftCalendarControllerDays200Item): AppShiftDay => ({
  date: day.date,
  startsAt: day.startsAt,
  endsAt: day.endsAt,
  programName: day.programName ?? null,
  corrected: day.corrected,
  segments: day.segments.map((segment) => ({
    ...toShift(segment),
    startsAt: segment.startsAt,
    endsAt: segment.endsAt,
    closedGap: segment.closedGap,
  })),
});
