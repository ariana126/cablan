import { ApplicationException } from '@framework/application';

// An equipment's PM history asked for in a time that cannot be read: from an
// instant after the one it is asked until, or by shifts and a range at once. A
// 400 `validation-error` on `field`, like any other malformed filter.
export class InvalidPmHistoryRange extends ApplicationException {
  private constructor(
    public readonly field: 'from' | 'shifts',
    message: string,
  ) {
    super(message);
  }

  public static startingAfterEnd(from: Date, to: Date): InvalidPmHistoryRange {
    return new InvalidPmHistoryRange(
      'from',
      `from must not be after to (${from.toISOString()} – ${to.toISOString()})`,
    );
  }

  public static shiftsWithRange(): InvalidPmHistoryRange {
    return new InvalidPmHistoryRange(
      'shifts',
      'shifts must not be given together with from or to',
    );
  }
}
