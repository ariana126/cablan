import { UnitOfWork } from '@framework/application';
import { Clock } from '@framework/domain';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { SHIFT_CALENDAR_LOCK } from '@shift-scheduling/application/service/shift-calendar-lock';
import { ShiftProgramRepository } from '@shift-scheduling/domain/service/shift-program.repository';

import { CancelShiftProgramCommand } from './cancel-shift-program.command';

@CommandHandler(CancelShiftProgramCommand)
export class CancelShiftProgramHandler implements ICommandHandler<
  CancelShiftProgramCommand,
  void
> {
  constructor(
    private readonly programs: ShiftProgramRepository,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: CancelShiftProgramCommand): Promise<void> {
    await this.unitOfWork.runExclusively(SHIFT_CALENDAR_LOCK, async () => {
      const program = await this.programs.get(command.programId);
      program.cancel(this.clock.now());
      await this.programs.delete(program);
    });
  }
}
