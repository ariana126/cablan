import { Injectable } from '@nestjs/common';
import { ShiftCalendar } from '@shift-scheduling/domain/service/shift-calendar';
import { ShiftDayCorrectionRepository } from '@shift-scheduling/domain/service/shift-day-correction.repository';
import { ShiftProgramRepository } from '@shift-scheduling/domain/service/shift-program.repository';

/**
 * The calendar as it stands. Two reads, so call it inside a unit of work: a
 * command's own lock, or a query's snapshot.
 */
@Injectable()
export class ShiftCalendarLoader {
  constructor(
    private readonly programs: ShiftProgramRepository,
    private readonly corrections: ShiftDayCorrectionRepository,
  ) {}

  async read(): Promise<ShiftCalendar> {
    const programs = await this.programs.list();
    const corrections = await this.corrections.list();
    return new ShiftCalendar(programs, corrections);
  }
}
