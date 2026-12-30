import { CancelShiftProgramHandler } from './cancel-shift-program/cancel-shift-program.handler';
import { CorrectShiftDayHandler } from './correct-shift-day/correct-shift-day.handler';
import { DefineShiftProgramHandler } from './define-shift-program/define-shift-program.handler';
import { EditShiftProgramHandler } from './edit-shift-program/edit-shift-program.handler';

export const CommandHandlers = [
  DefineShiftProgramHandler,
  EditShiftProgramHandler,
  CancelShiftProgramHandler,
  CorrectShiftDayHandler,
];
