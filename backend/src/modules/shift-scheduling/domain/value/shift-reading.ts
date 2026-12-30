import { ShiftSnapshot } from '../events/shift.snapshot';
import { ShiftName } from './shift-name.vo';

/** A stretch of a day as it reads: «صبح 06:00 تا 18:00», gaps as «تعطیل». */
export interface ShiftReading {
  readonly name: ShiftName;
  /** `HH:mm` on the Tehran clock. */
  readonly from: string;
  /** `HH:mm`; equal to `from` when it lasts a whole day. */
  readonly to: string;
}

export function snapshotOf({ name, from, to }: ShiftReading): ShiftSnapshot {
  return { name: name.asString(), from, to };
}
