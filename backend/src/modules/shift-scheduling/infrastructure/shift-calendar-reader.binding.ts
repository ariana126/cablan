import {
  ShiftCalendarReader,
  ShiftRef,
  TimeWindow,
  UnitOfWork,
} from '@framework/application';
import { Injectable } from '@nestjs/common';
import { ShiftCalendarLoader } from '@shift-scheduling/application/service/shift-calendar-loader';
import { ShiftCalendar } from '@shift-scheduling/domain/service/shift-calendar';
import { isJalaliDate } from '@shift-scheduling/domain/tehran-time';

/** Framework's port on this module's calendar, for the modules that read it. */
@Injectable()
export class ShiftSchedulingShiftCalendarReader extends ShiftCalendarReader {
  constructor(
    private readonly calendarLoader: ShiftCalendarLoader,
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

  async windowsOf({ date, name }: ShiftRef): Promise<TimeWindow[]> {
    // The calendar refuses a date that doesn't exist, such as 1405/13/45.
    if (!isJalaliDate(date)) return [];
    const calendar = await this.calendar();
    return calendar
      .daysBetween(date, date)
      .flatMap((day) => calendar.segmentsOf(day))
      .filter((segment) => segment.name.asString() === name)
      .map(({ startsAt, endsAt }) => ({ start: startsAt, end: endsAt }));
  }

  private calendar(): Promise<ShiftCalendar> {
    return this.unitOfWork.readOnSnapshot(() => this.calendarLoader.read());
  }
}
