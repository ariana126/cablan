import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { ShiftCalendarLoader } from '@shift-scheduling/application/service/shift-calendar-loader';
import { ShiftDayCorrection } from '@shift-scheduling/domain/shift-day-correction.aggregate';
import { ShiftProgram } from '@shift-scheduling/domain/shift-program.aggregate';

import { FixedClock } from './fixed-clock';
import { InMemoryShiftDayCorrectionRepository } from './in-memory-shift-day-correction-repository';
import { InMemoryShiftProgramRepository } from './in-memory-shift-program-repository';

/** What a handler spec starts from: the stored records, and now. */
export function shiftSchedulingWorld(options: {
  now: Date;
  programs?: readonly ShiftProgram[];
  corrections?: readonly ShiftDayCorrection[];
}) {
  const programs = new InMemoryShiftProgramRepository(
    ...(options.programs ?? []),
  );
  const corrections = new InMemoryShiftDayCorrectionRepository(
    ...(options.corrections ?? []),
  );
  return {
    programs,
    corrections,
    calendar: new ShiftCalendarLoader(programs, corrections),
    clock: new FixedClock(options.now),
    unitOfWork: new ImmediateUnitOfWork(),
  };
}
