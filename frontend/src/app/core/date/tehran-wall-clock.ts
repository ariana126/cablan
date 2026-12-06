import { toIsoCalendarDate } from './calendar-date';

/** Asia/Tehran's offset from UTC — one constant since Iran abolished DST (see tehran-day-bounds). */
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
 * A date and time picked in the Jalali pickers, read as **Tehran's** wall clock (the QC business
 * states every time in factory time, issue #145) and returned as an ISO instant. The pickers write a
 * local `Date`, so only its local fields count — as `tehranDayStart` reads a picked day. `'start'`
 * is the picked minute's first instant; `'end'` its last, so an inclusive `to` takes that minute in.
 */
export function tehranInstant(picked: Date, edge: 'start' | 'end'): string {
  const time = `${pad(picked.getHours())}:${pad(picked.getMinutes())}`;
  const seconds = edge === 'start' ? '00.000' : '59.999';
  return new Date(`${toIsoCalendarDate(picked)}T${time}:${seconds}${TEHRAN_OFFSET}`).toISOString();
}

/**
 * The reverse: an instant's Tehran wall-clock date and time as a local `Date` (seconds dropped),
 * which is what the pickers show — to open a custom range on the range last applied.
 */
export function tehranWallClock(instant: string): Date {
  const parts = TEHRAN_FIELDS.formatToParts(new Date(instant));
  const part = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((candidate) => candidate.type === type)?.value);
  return new Date(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'));
}
