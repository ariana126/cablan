import { ShiftRef, UnitOfWork } from '@framework/application';
import { Clock } from '@framework/domain';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ShiftCalendarLoader } from '@shift-scheduling/application/service/shift-calendar-loader';
import { recentShifts } from '@shift-scheduling/domain/service/recent-shifts';

import { ListRecentShiftsQuery } from './list-recent-shifts.query';

@QueryHandler(ListRecentShiftsQuery)
export class ListRecentShiftsHandler implements IQueryHandler<ListRecentShiftsQuery> {
  constructor(
    private readonly calendarLoader: ShiftCalendarLoader,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute({ preset }: ListRecentShiftsQuery): Promise<ShiftRef[]> {
    const calendar = await this.unitOfWork.readOnSnapshot(() =>
      this.calendarLoader.read(),
    );
    return recentShifts(calendar, preset, this.clock.now());
  }
}
