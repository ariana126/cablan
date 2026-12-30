import { ApplicationException } from '@framework/application';

// A correction that would change the shift, or closed stretch, running now. A
// 409 `current-shift-cannot-be-corrected`.
export class CurrentShiftCannotBeCorrected extends ApplicationException {
  private constructor(message: string) {
    super(message);
  }

  public static onDay(date: string): CurrentShiftCannotBeCorrected {
    return new CurrentShiftCannotBeCorrected(
      `The correction of ${date} would change the shift running now`,
    );
  }
}
