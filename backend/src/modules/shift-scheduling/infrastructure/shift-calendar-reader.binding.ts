import {
  ShiftCalendarReader,
  ShiftPreset,
  ShiftRef,
  TimeWindow,
  UnitOfWork,
} from '@framework/application';
import { Clock } from '@framework/domain';
import { Injectable } from '@nestjs/common';
import { ShiftCalendarLoader } from '@shift-scheduling/application/service/shift-calendar-loader';
import { recentShifts } from '@shift-scheduling/domain/service/recent-shifts';
import { ShiftCalendar } from '@shift-scheduling/domain/service/shift-calendar';
import { isJalaliDate } from '@shift-scheduling/domain/tehran-time';

/** Framework's port on this module's calendar, for the modules that read it. */
@Injectable()
export class ShiftSchedulingShiftCalendarReader extends ShiftCalendarReader {
  constructor(
    private readonly calendarLoader: ShiftCalendarLoader,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {
    super();
  }

  async shiftsAt(instants: readonly Date[]): Promise<(ShiftRef | null)[]> {
    const calendar = await this.calendar();
    return instants.map((instant) => {
      const day = calendar.dayAt(instant);
      const segment = calendar.segmentAt(instant);
      return day && segment
        ? { date: day.date, name: segment.name.asString() }
        : null;
    });
  }

  async windowsOf(shifts: readonly ShiftRef[]): Promise<TimeWindow[]> {
    const namesByDate = new Map<string, Set<string>>();
    for (const { date, name } of shifts) {
      // The calendar refuses a date that doesn't exist, such as 1405/13/45.
      if (!isJalaliDate(date)) continue;
      namesByDate.set(date, (namesByDate.get(date) ?? new Set()).add(name));
    }
    if (namesByDate.size === 0) return [];

    const calendar = await this.calendar();
    return [...namesByDate]
      .flatMap(([date, names]) =>
        calendar
          .daysBetween(date, date)
          .flatMap((day) => calendar.segmentsOf(day))
          .filter((segment) => names.has(segment.name.asString())),
      )
      .map(({ startsAt, endsAt }) => ({ start: startsAt, end: endsAt }))
      .toSorted((a, b) => a.start.getTime() - b.start.getTime());
  }

  async recentShifts(preset: ShiftPreset): Promise<ShiftRef[]> {
    const calendar = await this.calendar();
    return recentShifts(calendar, preset, this.clock.now());
  }

  private calendar(): Promise<ShiftCalendar> {
    return this.unitOfWork.readOnSnapshot(() => this.calendarLoader.read());
  }
}
