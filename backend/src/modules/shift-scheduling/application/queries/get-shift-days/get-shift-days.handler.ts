import { UnitOfWork } from '@framework/application';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ShiftCalendarReader } from '@shift-scheduling/application/service/shift-calendar-reader';
import { jalaliDateOf } from '@shift-scheduling/domain/tehran-time';

import { GetShiftDaysQuery } from './get-shift-days.query';
import { ShiftDayReadModel } from './shift-day.read-model';

@QueryHandler(GetShiftDaysQuery)
export class GetShiftDaysHandler implements IQueryHandler<GetShiftDaysQuery> {
  constructor(
    private readonly calendarReader: ShiftCalendarReader,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(query: GetShiftDaysQuery): Promise<ShiftDayReadModel[]> {
    const whole = await this.unitOfWork.readOnSnapshot(() =>
      this.calendarReader.read(),
    );
    const calendar = query.withoutProgramId
      ? whole.without(query.withoutProgramId)
      : whole;
    return calendar
      .daysBetween(jalaliDateOf(query.from), jalaliDateOf(query.to))
      .map((day) => ({
        date: day.date,
        startsAt: day.startsAt,
        endsAt: day.endsAt,
        programName: day.programName,
        corrected: day.corrected,
        segments: calendar.segmentsOf(day).map((segment) => ({
          name: segment.name.asString(),
          from: segment.from,
          to: segment.to,
          startsAt: segment.startsAt,
          endsAt: segment.endsAt,
          closedGap: segment.closedGap,
        })),
      }));
  }
}
