import { ShiftSnapshot } from './shift.snapshot';

export interface ShiftProgramSnapshot {
  readonly name: string;
  readonly kind: 'one_time' | 'repeating';
  readonly startsAt: Date;
  readonly cycleDays: number;
  /** The shifts of each cycle day, in order; a day without any is empty. */
  readonly days: readonly (readonly ShiftSnapshot[])[];
}
