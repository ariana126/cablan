import { ValueObject } from '@framework/domain';

import { ShiftSnapshot } from '../events/shift.snapshot';
import { ShiftName } from './shift-name.vo';
import { WallClockTime } from './wall-clock-time.vo';

/**
 * A named span of clock time. Whether it is a valid shift depends on when its
 * day begins, so `DayShifts` checks that.
 */
export class ShiftSpec extends ValueObject {
  private constructor(
    public readonly name: ShiftName,
    public readonly from: WallClockTime,
    public readonly to: WallClockTime,
  ) {
    super();
  }

  static fromSnapshot({ name, from, to }: ShiftSnapshot): ShiftSpec {
    return new ShiftSpec(
      ShiftName.of(name),
      WallClockTime.fromString(from),
      WallClockTime.fromString(to),
    );
  }
}
