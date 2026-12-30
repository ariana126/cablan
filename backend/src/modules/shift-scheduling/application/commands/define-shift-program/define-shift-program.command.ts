import { PlannedShiftProgram } from '@shift-scheduling/application/service/planned-shift-program';

/** A new program, from a start the calendar allows. */
export class DefineShiftProgramCommand {
  constructor(public readonly program: PlannedShiftProgram) {}
}
