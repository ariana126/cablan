import { ApplicationException } from '@framework/application';

// No shift day starts on the date, or at the instant, asked for. A 404
// `shift-day-not-found`.
export class ShiftDayNotFound extends ApplicationException {
  private constructor(
    message: string,
    // The Jalali date, `1405/10/16`.
    public readonly date: string,
  ) {
    super(message);
  }

  public static on(date: string): ShiftDayNotFound {
    return new ShiftDayNotFound(`No such shift day on ${date}`, date);
  }
}
