/** A shift of the factory's calendar, named by its day and its name. */
export interface ShiftRef {
  /** The Jalali date its shift day started on, `1405/10/16`, in Latin digits. */
  readonly date: string;
  /** «صبح», «عصر», «شب», «تعطیل» for closed time, or a custom name. */
  readonly name: string;
}

export interface TimeWindow {
  readonly start: Date;
  /** Exclusive. */
  readonly end: Date;
}

/**
 * The factory's shift calendar as it stands now, corrections included, for a
 * module that only needs to place instants in it. Each call loads the whole
 * calendar, so ask once for many instants. Bound by `shift-scheduling`.
 */
export abstract class ShiftCalendarReader {
  /** The shift of each instant, in order; `null` where no program covers it. */
  abstract shiftsAt(instants: readonly Date[]): Promise<(ShiftRef | null)[]>;

  /**
   * Every stretch of that shift day with that name, which can be several; `[]`
   * when the day or the name doesn't exist.
   */
  abstract windowsOf(shift: ShiftRef): Promise<TimeWindow[]>;
}
