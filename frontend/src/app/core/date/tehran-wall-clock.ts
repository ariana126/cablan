import { toIsoCalendarDate } from './calendar-date';

/** Asia/Tehran's offset from UTC: one constant, since Iran abolished daylight saving time in 2022. */
const TEHRAN_OFFSET = '+03:30';

const TEHRAN_FIELDS = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Tehran',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
});

const pad = (value: number): string => String(value).padStart(2, '0');

/**
 * A date and time picked in the Jalali pickers, read as **Tehran's** wall clock and returned as the
 * ISO instant at which that minute starts. The pickers write a local `Date`, so only its local fields
 * count.
 */
export function tehranInstant(picked: Date): string {
  const time = `${pad(picked.getHours())}:${pad(picked.getMinutes())}`;
  return new Date(`${toIsoCalendarDate(picked)}T${time}:00.000${TEHRAN_OFFSET}`).toISOString();
}

/**
 * The reverse: an instant's Tehran wall-clock date and time as a local `Date` (seconds dropped),
 * which is what the pickers show.
 */
export function tehranWallClock(instant: string): Date {
  const parts = TEHRAN_FIELDS.formatToParts(new Date(instant));
  const part = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((candidate) => candidate.type === type)?.value);
  return new Date(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'));
}
