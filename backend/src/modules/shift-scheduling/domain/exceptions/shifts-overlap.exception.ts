import { DomainException } from '@framework/domain';

import { describeDay, ShiftDayReference } from '../value/shift-day-reference';

// Two shifts of one day overlap; `first` starts first. A 400 `shifts-overlap`.
export class ShiftsOverlap extends DomainException {
  private constructor(
    message: string,
    public readonly where: ShiftDayReference,
    public readonly first: string,
    public readonly second: string,
  ) {
    super(message);
  }

  public static of(
    where: ShiftDayReference,
    first: string,
    second: string,
  ): ShiftsOverlap {
    return new ShiftsOverlap(
      `Shifts "${first}" and "${second}" of ${describeDay(where)} overlap`,
      where,
      first,
      second,
    );
  }
}
