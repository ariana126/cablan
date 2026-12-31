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
 * «شیفت جاری», «شیفت قبلی», «روز قبلی», «هفته قبلی» and «ماه قبلی»; what each
 * covers is `shift-scheduling`'s rule.
 */
export const SHIFT_PRESETS = [
  'current',
  'previous',
  'previous-day',
  'previous-week',
  'previous-month',
] as const;

export type ShiftPreset = (typeof SHIFT_PRESETS)[number];

/**
 * The factory's shift calendar as it stands now, corrections included, for a
 * module that only needs to place instants in it. Each call loads the whole
 * calendar, so ask once for many instants. Bound by `shift-scheduling`.
 */
export abstract class ShiftCalendarReader {
  /** The shift of each instant, in order; `null` where no program covers it. */
  abstract shiftsAt(instants: readonly Date[]): Promise<(ShiftRef | null)[]>;

  /**
   * Every stretch of those shifts, each once, in time order; a day or a name
   * that doesn't exist adds nothing. A shift can have several stretches.
   */
  abstract windowsOf(shifts: readonly ShiftRef[]): Promise<TimeWindow[]>;

  /**
   * The shifts a preset means now, by `Clock`; `[]` where no program covers
   * now.
   */
  abstract recentShifts(preset: ShiftPreset): Promise<ShiftRef[]>;
}
