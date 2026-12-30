import { ShiftSpec } from '@shift-scheduling/domain/value/shift-spec.vo';

/** What the shifts of one shift day really were, or will be. */
export class CorrectShiftDayCommand {
  constructor(
    /** The Gregorian date the day starts on in Tehran, `2027-01-06`. */
    public readonly date: string,
    /** Which day of that date, when two start on it; `null` for the first. */
    public readonly startsAt: Date | null,
    public readonly shifts: readonly ShiftSpec[],
  ) {}
}
