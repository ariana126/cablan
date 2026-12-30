import { UnitOfWork } from '@framework/application';
import { Clock } from '@framework/domain';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ShiftCalendarLoader } from '@shift-scheduling/application/service/shift-calendar-loader';

import { CurrentShiftReadModel } from './current-shift.read-model';
import { GetCurrentShiftQuery } from './get-current-shift.query';

@QueryHandler(GetCurrentShiftQuery)
export class GetCurrentShiftHandler implements IQueryHandler<GetCurrentShiftQuery> {
  constructor(
    private readonly calendarLoader: ShiftCalendarLoader,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(): Promise<CurrentShiftReadModel | null> {
    const calendar = await this.unitOfWork.readOnSnapshot(() =>
      this.calendarLoader.read(),
    );
    const now = this.clock.now();
    const day = calendar.dayAt(now);
    const segment = calendar.segmentAt(now);
    if (day === null || segment === null) return null;
    return {
      date: day.date,
      name: segment.name.asString(),
      from: segment.from,
      to: segment.to,
      startsAt: segment.startsAt,
      endsAt: segment.endsAt,
    };
  }
}
