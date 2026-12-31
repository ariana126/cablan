import { plusTehranDays, tehranJalaliDate } from '../tehran-time';
import { ShiftCalendar, ShiftDay } from './shift-calendar';

export const RECENT_SHIFTS_PRESETS = [
  'current',
  'previous',
  'previous-day',
  'previous-week',
  'previous-month',
] as const;

export type RecentShiftsPreset = (typeof RECENT_SHIFTS_PRESETS)[number];

/** Framework's `ShiftRef`, which the domain can't import. */
export interface RecentShift {
  /** Jalali, `1405/10/16`: the date its shift day started on. */
  readonly date: string;
  readonly name: string;
}

/** How many shift days before the running one «شیفت قبلی» is looked for in. */
const PREVIOUS_LOOKS_BACK = 7;

/** And «روز قبلی», so that a long shutdown can't make it walk all of history. */
const PREVIOUS_DAY_LOOKS_BACK = 31;

const A_DAY_OF_WORK = 24 * 60 * 60 * 1000;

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
    case 'previous-day': {
      return distinct(lastDayOfWork(calendar, today, running.startsAt));
    }
    case 'previous-week': {
      return shiftsWithin(calendar, today, running.startsAt, 7);
    }
    case 'previous-month': {
      return shiftsWithin(calendar, today, running.startsAt, 30);
    }
  }
}

/**
 * The working shifts that ended by `cut`, latest first until they add up to 24
 * hours, the one that gets there kept whole. Returned in time order.
 */
function lastDayOfWork(
  calendar: ShiftCalendar,
  today: ShiftDay,
  cut: Date,
): RecentShift[] {
  const shifts: RecentShift[] = [];
  let worked = 0;
  const latestFirst = calendar
    .daysThrough(today, PREVIOUS_DAY_LOOKS_BACK)
    .toReversed();
  for (const day of latestFirst) {
    for (const segment of calendar.segmentsOf(day).toReversed()) {
      const { name, startsAt, endsAt } = segment;
      if (name.kind === 'closed' || endsAt > cut) continue;
      shifts.unshift({ date: day.date, name: name.asString() });
      worked += endsAt.getTime() - startsAt.getTime();
      if (worked >= A_DAY_OF_WORK) return shifts;
    }
  }
  return shifts;
}

/**
 * Every shift and closed stretch that lies wholly in the `days` Tehran days
 * before `cut`.
 */
function shiftsWithin(
  calendar: ShiftCalendar,
  today: ShiftDay,
  cut: Date,
  days: number,
): RecentShift[] {
  const windowStart = plusTehranDays(cut, -days);
  // A date earlier, for the shift day that began the evening before.
  const shiftDays = calendar.daysBetween(
    tehranJalaliDate(plusTehranDays(windowStart, -1)),
    today.date,
  );
  return distinct(
    shiftDays.flatMap((day) =>
      calendar
        .segmentsOf(day)
        .filter(
          ({ startsAt, endsAt }) => startsAt >= windowStart && endsAt <= cut,
        )
        .map(({ name }) => ({ date: day.date, name: name.asString() })),
    ),
  );
}

/** Each date and name once, where it first appears. */
function distinct(shifts: readonly RecentShift[]): RecentShift[] {
  return [
    ...new Map(
      shifts.map((shift) => [`${shift.date} ${shift.name}`, shift]),
    ).values(),
  ];
}
