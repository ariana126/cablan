export interface ShiftSegmentReadModel {
  readonly name: string;
  /** `HH:mm` on the Tehran clock. */
  readonly from: string;
  readonly to: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  /** A gap the program left; `false` for an explicit «تعطیل» shift. */
  readonly closedGap: boolean;
}

export interface ShiftDayReadModel {
  /** Jalali, `1405/10/16`. */
  readonly date: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  /** `null` for a corrected day no program covers any more. */
  readonly programName: string | null;
  readonly corrected: boolean;
  readonly segments: readonly ShiftSegmentReadModel[];
}
