import { ApplicationException } from '@framework/application';

// A start in the past, before the end of the current shift, or in the middle
// of a later one. A 409 `shift-program-starts-too-early`.
export class ShiftProgramStartsTooEarly extends ApplicationException {
  private constructor(message: string) {
    super(message);
  }

  public static at(startsAt: Date): ShiftProgramStartsTooEarly {
    return new ShiftProgramStartsTooEarly(
      `A shift program may not start at ${startsAt.toISOString()}`,
    );
  }
}
