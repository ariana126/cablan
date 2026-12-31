import { formatPersianNumber } from '../i18n/persian-numerals';

/** What a QC record shows when it is the first of its activity on its equipment. */
export const NO_PREVIOUS_EXECUTION = 'بدون سابقه قبلی';

/** What a dashboard gap says when no stretch of consecutive shifts holds two visits (or records). */
export const NO_GAP = 'قابل محاسبه نیست';

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

/**
 * The time since the previous record of the same activity on the same equipment (issue #119), as
 * the API's whole `intervalMinutes`, worded by `formatQcDuration`. `null` (no earlier record) is
 * `NO_PREVIOUS_EXECUTION`.
 */
export function formatQcInterval(intervalMinutes: number | null): string {
  return intervalMinutes === null ? NO_PREVIOUS_EXECUTION : formatQcDuration(intervalMinutes);
}

/**
 * A gap on the inspection monitoring dashboard (issue #145) — the average or longest time between
 * visits, or the time since the last one — worded by `formatQcDuration`; `null` is `NO_GAP`.
 */
export function formatQcGap(minutes: number | null): string {
  return minutes === null ? NO_GAP : formatQcDuration(minutes);
}

/**
 * Whole minutes as their non-zero day, hour and minute parts joined by « و » — «۱ روز و ۳ ساعت و
 * ۲۰ دقیقه», «۲ ساعت» — and «۰ دقیقه» for none.
 *
 * Each part is a quantity a visitor reads, so it is in Persian digits (`formatPersianNumber`), as
 * «مقدار تاخیر» («۲ روز») is on the PM pages.
 */
export function formatQcDuration(totalMinutes: number): string {
  const days = Math.floor(totalMinutes / MINUTES_PER_DAY);
  const hours = Math.floor((totalMinutes % MINUTES_PER_DAY) / MINUTES_PER_HOUR);
  const minutes = totalMinutes % MINUTES_PER_HOUR;
  const parts = [
    [days, 'روز'],
    [hours, 'ساعت'],
    [minutes, 'دقیقه'],
  ] as const;
  const shown = parts
    .filter(([amount]) => amount > 0)
    .map(([amount, unit]) => `${formatPersianNumber(amount)} ${unit}`);
  return shown.length > 0 ? shown.join(' و ') : `${formatPersianNumber(0)} دقیقه`;
}
