import { DomainException } from '@framework/domain';

// The inspection monitoring dashboard asked for a time it cannot read: more
// than one of a preset, shifts and a range, one bound without the other, or
// `from` after `to`. The module's mapper makes it a 400 `validation-error` on
// `field` — for `from` after `to` the same error, word for word, as the QC
// records' `InvalidQcExecutionRange`.
export class InvalidQcDashboardRange extends DomainException {
  private constructor(
    public readonly field: 'preset' | 'shifts' | 'from' | 'to',
    message: string,
  ) {
    super(message);
  }

  public static presetWithSelection(): InvalidQcDashboardRange {
    return new InvalidQcDashboardRange(
      'preset',
      'preset must not be given together with shifts, from or to',
    );
  }

  public static shiftsWithRange(): InvalidQcDashboardRange {
    return new InvalidQcDashboardRange(
      'shifts',
      'shifts must not be given together with from or to',
    );
  }

  public static missing(field: 'from' | 'to'): InvalidQcDashboardRange {
    const other = field === 'from' ? 'to' : 'from';
    return new InvalidQcDashboardRange(
      field,
      `${field} must be given together with ${other}`,
    );
  }

  public static startingAfterEnd(
    from: Date,
    to: Date,
  ): InvalidQcDashboardRange {
    return new InvalidQcDashboardRange(
      'from',
      `from must not be after to (${from.toISOString()} – ${to.toISOString()})`,
    );
  }
}
