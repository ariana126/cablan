import { UnitOfWork } from '@framework/application';
import { Clock, Identity } from '@framework/domain';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ShiftProgramStartsTooEarly } from '@shift-scheduling/application/exceptions';
import { detailsOf } from '@shift-scheduling/application/service/planned-shift-program';
import { SHIFT_CALENDAR_LOCK } from '@shift-scheduling/application/service/shift-calendar-lock';
import { ShiftCalendarReader } from '@shift-scheduling/application/service/shift-calendar-reader';
import { ShiftProgramRepository } from '@shift-scheduling/domain/service/shift-program.repository';
import { ShiftProgram } from '@shift-scheduling/domain/shift-program.aggregate';

import { DefineShiftProgramCommand } from './define-shift-program.command';

@CommandHandler(DefineShiftProgramCommand)
export class DefineShiftProgramHandler implements ICommandHandler<
  DefineShiftProgramCommand,
  { id: string }
> {
  constructor(
    private readonly programs: ShiftProgramRepository,
    private readonly calendarReader: ShiftCalendarReader,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: DefineShiftProgramCommand): Promise<{ id: string }> {
    return this.unitOfWork.runExclusively(SHIFT_CALENDAR_LOCK, async () => {
      const details = detailsOf(command.program);
      const calendar = await this.calendarReader.read();
      if (!calendar.canProgramStartAt(details.startsAt, this.clock.now())) {
        throw ShiftProgramStartsTooEarly.at(details.startsAt);
      }

      const program = ShiftProgram.define({ id: Identity.new(), ...details });
      await this.programs.save(program);
      return { id: program.id.asString() };
    });
  }
}
