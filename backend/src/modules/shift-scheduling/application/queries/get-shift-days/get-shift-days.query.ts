import { Identity } from '@framework/domain';

/** The shift days that start on these Tehran dates, both included. */
export class GetShiftDaysQuery {
  constructor(
    /** Gregorian, `2027-01-06`. */
    public readonly from: string,
    public readonly to: string,
    /** Read the calendar as if this program did not exist. */
    public readonly withoutProgramId: Identity | null,
  ) {}
}
