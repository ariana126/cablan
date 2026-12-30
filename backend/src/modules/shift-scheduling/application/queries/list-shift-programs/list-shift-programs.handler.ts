import { Clock } from '@framework/domain';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ShiftCalendar } from '@shift-scheduling/domain/service/shift-calendar';
import { ShiftProgramRepository } from '@shift-scheduling/domain/service/shift-program.repository';

import { ListShiftProgramsQuery } from './list-shift-programs.query';
import { ShiftProgramReadModel } from './shift-program.read-model';

@QueryHandler(ListShiftProgramsQuery)
export class ListShiftProgramsHandler implements IQueryHandler<ListShiftProgramsQuery> {
  constructor(
    private readonly programs: ShiftProgramRepository,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<ShiftProgramReadModel[]> {
    const programs = await this.programs.list();
    // No correction changes where a program stands.
    const calendar = new ShiftCalendar(programs, []);
    const now = this.clock.now();
    return programs.map((program) => {
      const { name, kind, startsAt, cycleDays, days } = program.toSnapshot();
      return {
        id: program.id.asString(),
        name,
        kind,
        startsAt,
        cycleDays,
        status: calendar.statusOf(program, now),
        days: days.map((shifts) => ({ shifts })),
      };
    });
  }
}
