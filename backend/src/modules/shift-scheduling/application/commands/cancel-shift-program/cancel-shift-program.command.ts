import { Identity } from '@framework/domain';

/** Calls off a program that has not started. */
export class CancelShiftProgramCommand {
  constructor(public readonly programId: Identity) {}
}
