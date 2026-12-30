import { UnitOfWork } from '@framework/application';
import { Clock } from '@framework/domain';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { ShiftProgramStartsTooEarly } from '@shift-scheduling/application/exceptions';
import { detailsOf } from '@shift-scheduling/application/service/planned-shift-program';
import { SHIFT_CALENDAR_LOCK } from '@shift-scheduling/application/service/shift-calendar-lock';
import { ShiftCalendarReader } from '@shift-scheduling/application/service/shift-calendar-reader';
import { ShiftProgramRepository } from '@shift-scheduling/domain/service/shift-program.repository';

import { EditShiftProgramCommand } from './edit-shift-program.command';

@CommandHandler(EditShiftProgramCommand)
export class EditShiftProgramHandler implements ICommandHandler<
  EditShiftProgramCommand,
  void
> {
  constructor(
    private readonly programs: ShiftProgramRepository,
    private readonly calendarReader: ShiftCalendarReader,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: EditShiftProgramCommand): Promise<void> {
    await this.unitOfWork.runExclusively(SHIFT_CALENDAR_LOCK, async () => {
      const now = this.clock.now();
      const program = await this.programs.get(command.programId);
      // Before anything is said of the new details: a started program is
      // refused as started, whatever it was to become.
      program.assertNotStarted(now);

      const details = detailsOf(command.program);
      const calendar = await this.calendarReader.read();
      // Its own days must not stand in the way of its new start.
      const others = calendar.without(program.id);
      if (!others.canProgramStartAt(details.startsAt, now)) {
        throw ShiftProgramStartsTooEarly.at(details.startsAt);
      }

      program.edit(details, now);
      await this.programs.save(program);
    });
  }
}
