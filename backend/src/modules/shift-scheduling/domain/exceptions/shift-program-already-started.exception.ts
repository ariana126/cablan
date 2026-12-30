import { DomainException } from '@framework/domain';

// An edit or a cancellation of a program that has started. A 409
// `shift-program-already-started`.
export class ShiftProgramAlreadyStarted extends DomainException {
  private constructor(
    message: string,
    public readonly programId: string,
  ) {
    super(message);
  }

  public static withId(programId: string): ShiftProgramAlreadyStarted {
    return new ShiftProgramAlreadyStarted(
      `Shift program ${programId} has already started`,
      programId,
    );
  }
}
