import { plusTehranDays, tehranJalaliDate } from '../tehran-time';
import { ShiftCalendar, ShiftDay } from './shift-calendar';

export const RECENT_SHIFTS_PRESETS = [
  'current',
  'previous',
  'today',
  'last-7-days',
  'last-30-days',
] as const;

export type RecentShiftsPreset = (typeof RECENT_SHIFTS_PRESETS)[number];

/** Framework's `ShiftRef`, which the domain can't import. */
export interface RecentShift {
  /** Jalali, `1405/10/16`: the date its shift day started on. */
  readonly date: string;
  readonly name: string;
}

/** How many shift days before the running one «شیفت قبل» is looked for in. */
const PREVIOUS_LOOKS_BACK = 7;

/**
 * The shifts a preset means at `now`, each date and name once, in time order.
 * Nothing where no program covers `now`.
 */
export function recentShifts(
  calendar: ShiftCalendar,
  preset: RecentShiftsPreset,
  now: Date,
): RecentShift[] {
  const today = calendar.dayAt(now);
  const running = calendar.segmentAt(now);
  if (today === null || running === null) return [];

  switch (preset) {
    case 'current': {
      return [{ date: today.date, name: running.name.asString() }];
    }
    case 'previous': {
      return calendar
        .daysThrough(today, PREVIOUS_LOOKS_BACK)
        .flatMap((day) =>
          calendar
            .segmentsOf(day)
            .filter(
              ({ name, endsAt }) =>
                name.kind !== 'closed' && endsAt <= running.startsAt,
            )
            .map(({ name }) => ({ date: day.date, name: name.asString() })),
        )
        .slice(-1);
    }
    case 'today': {
      return shiftsOf(calendar, [today]);
    }
    case 'last-7-days': {
      return shiftsOf(calendar, daysSince(calendar, today, 6));
    }
    case 'last-30-days': {
      return shiftsOf(calendar, daysSince(calendar, today, 29));
    }
  }
}

/** The shift days dated from `count` calendar days before `day` through its date. */
function daysSince(
  calendar: ShiftCalendar,
  day: ShiftDay,
  count: number,
): ShiftDay[] {
  return calendar.daysBetween(
    tehranJalaliDate(plusTehranDays(day.startsAt, -count)),
    day.date,
  );
}

function shiftsOf(
  calendar: ShiftCalendar,
  days: readonly ShiftDay[],
): RecentShift[] {
  const refs = new Map<string, RecentShift>();
  for (const day of days) {
    for (const segment of calendar.segmentsOf(day)) {
      const name = segment.name.asString();
      refs.set(`${day.date} ${name}`, { date: day.date, name });
    }
  }
  return [...refs.values()];
}
