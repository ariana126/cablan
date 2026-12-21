import { formatTehranJalaliDateTime } from '../date/jalali-datetime';
import { formatPersianNumber } from '../i18n/persian-numerals';

/** What a QC fact shows for a time that is not there, as the other report pages do. */
export const NO_TIME = '—';

/** What «آخرین انجام» says for an activity never recorded on the equipment. */
export const NO_EXECUTION = 'بدون سابقه';

/** What an equipment's last visit says when none of its activities was ever recorded. */
export const NO_VISIT = 'بدون بازدید';

/** What a time ago says under a minute — and for a time a little ahead of the browser's clock. */
const JUST_NOW = 'همین الان';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** A day is 24 hours here, not a calendar day: elapsed time, not dates. */
const DAY_MS = 24 * HOUR_MS;

/**
 * A QC record's instant as Jalali date and `HH:mm` on **Tehran's** wall clock (issue #119): the
 * business states QC times in factory time, whatever the browser's own zone — as the PM folder does
 * for a deactivation. `null` or unreadable text is `NO_TIME`.
 */
export function qcTime(iso: string | null): string {
  if (iso === null || Number.isNaN(new Date(iso).getTime())) {
    return NO_TIME;
  }
  return formatTehranJalaliDateTime(iso);
}

/** «آخرین انجام» of a QC activity on an equipment: its time as `qcTime`, or «بدون سابقه». */
export function qcLastExecution(lastPerformedAt: string | null): string {
  return lastPerformedAt === null ? NO_EXECUTION : qcTime(lastPerformedAt);
}

/**
 * How long ago a QC record was, from `nowMs` — `/qc-inspection`'s «آخرین انجام». Only the largest
 * whole unit, rounded down, in Persian digits: «همین الان» under a minute, then «N دقیقه پیش», «N
 * ساعت پیش» and, from 24 hours on, «N روز پیش». Rounding down keeps a few seconds from tipping one
 * value into the next. An instant ahead of `nowMs` (the browser's clock a little behind the
 * server's) counts as no time at all, never a negative number. `null` is «بدون سابقه»; unreadable
 * text `NO_TIME`, as `qcTime` does. Time zones play no part: it is a difference of instants.
 */
export function qcTimeAgo(iso: string | null, nowMs: number): string {
  if (iso === null) {
    return NO_EXECUTION;
  }
  const at = Date.parse(iso);
  return Number.isNaN(at) ? NO_TIME : elapsedSince(at, nowMs);
}

/**
 * An equipment's last visit — the latest of its activities' `lastPerformedAt`, the last time any of
 * them was recorded — worded as `qcTimeAgo`; «بدون بازدید» when none was ever recorded.
 */
export function qcLastVisit(lastPerformedAts: readonly (string | null)[], nowMs: number): string {
  const instants = lastPerformedAts
    .filter((iso): iso is string => iso !== null)
    .map((iso) => Date.parse(iso))
    .filter((at) => !Number.isNaN(at));
  return instants.length === 0 ? NO_VISIT : elapsedSince(Math.max(...instants), nowMs);
}

function elapsedSince(atMs: number, nowMs: number): string {
  const elapsed = Math.max(0, nowMs - atMs);
  if (elapsed < MINUTE_MS) {
    return JUST_NOW;
  }
  if (elapsed < HOUR_MS) {
    return ago(elapsed / MINUTE_MS, 'دقیقه');
  }
  if (elapsed < DAY_MS) {
    return ago(elapsed / HOUR_MS, 'ساعت');
  }
  return ago(elapsed / DAY_MS, 'روز');
}

function ago(amount: number, unit: string): string {
  return `${formatPersianNumber(Math.floor(amount))} ${unit} پیش`;
}
