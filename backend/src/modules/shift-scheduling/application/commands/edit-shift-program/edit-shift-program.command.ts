import { Identity } from '@framework/domain';
import { PlannedShiftProgram } from '@shift-scheduling/application/service/planned-shift-program';

/** Every detail of a program that has not started, anew. */
export class EditShiftProgramCommand {
  constructor(
    public readonly programId: Identity,
    public readonly program: PlannedShiftProgram,
  ) {}
}
