import { ApplicationException } from '@framework/application';

// The QC records asked for in a time that cannot be read: from an instant
// after the one they are asked until, or by shifts and a range at once. A 400
// `validation-error` on `field`, like any other malformed filter.
export class InvalidQcExecutionRange extends ApplicationException {
  private constructor(
    public readonly field: 'from' | 'shifts',
    message: string,
  ) {
    super(message);
  }

  public static startingAfterEnd(
    from: Date,
    to: Date,
  ): InvalidQcExecutionRange {
    return new InvalidQcExecutionRange(
      'from',
      `from must not be after to (${from.toISOString()} – ${to.toISOString()})`,
    );
  }

  public static shiftsWithRange(): InvalidQcExecutionRange {
    return new InvalidQcExecutionRange(
      'shifts',
      'shifts must not be given together with from or to',
    );
  }
}
