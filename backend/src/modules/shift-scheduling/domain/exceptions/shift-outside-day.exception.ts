import { DomainException } from '@framework/domain';

import { describeDay, ShiftDayReference } from '../value/shift-day-reference';

// A shift that runs past the end of its day. A 400 `shift-outside-day`.
export class ShiftOutsideDay extends DomainException {
  private constructor(
    message: string,
    public readonly where: ShiftDayReference,
    public readonly shift: string,
  ) {
    super(message);
  }

  public static of(where: ShiftDayReference, shift: string): ShiftOutsideDay {
    return new ShiftOutsideDay(
      `Shift "${shift}" runs past the end of ${describeDay(where)}`,
      where,
      shift,
    );
  }
}
