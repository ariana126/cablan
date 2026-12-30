export interface CurrentShiftReadModel {
  /** The Jalali date of its shift day: a night shift's is the day before. */
  readonly date: string;
  readonly name: string;
  readonly from: string;
  readonly to: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
}
