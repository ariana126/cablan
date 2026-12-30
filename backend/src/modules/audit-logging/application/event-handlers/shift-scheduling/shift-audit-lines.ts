import { AuditChange } from '@audit-logging/application/service/audit-log.repository';
import { formatJalaliDateTime } from '@framework/domain';
import type { ShiftSnapshot } from '@shift-scheduling/domain/events/shift.snapshot';
import type { ShiftProgramSnapshot } from '@shift-scheduling/domain/events/shift-program.snapshot';
import type { ShiftProgramFieldChange } from '@shift-scheduling/domain/events/shift-program-edited.event';

const KIND_LABELS: Readonly<Record<ShiftProgramSnapshot['kind'], string>> = {
  one_time: 'یک باره',
  repeating: 'تکرارشونده',
};
const CLOSED = 'تعطیل';

/** «صبح 06:00 تا 18:00، شب 18:00 تا 06:00»; a day without a shift is «تعطیل». */
export function shiftsText(shifts: readonly ShiftSnapshot[]): string {
  return (
    shifts.map(({ name, from, to }) => `${name} ${from} تا ${to}`).join('، ') ||
    CLOSED
  );
}

/** On the factory's clock, as the shifts are: `1405/10/14 06:00`. */
const instantText = (instant: Date): string =>
  formatJalaliDateTime(instant, 'Asia/Tehran');

/** Field `day:<n>`, counted from 1, per cycle day. */
function dayTexts(days: ShiftProgramSnapshot['days']): Record<string, string> {
  return Object.fromEntries(
    days.map((shifts, index) => [`day:${index + 1}`, shiftsText(shifts)]),
  );
}

/** A whole program, or the fields given, each as its line's text. */
export function programTexts({
  name,
  kind,
  startsAt,
  cycleDays,
  days,
}: Partial<ShiftProgramSnapshot>): Record<string, string> {
  return {
    ...(name !== undefined && { name }),
    ...(kind !== undefined && { kind: KIND_LABELS[kind] }),
    ...(startsAt !== undefined && { startsAt: instantText(startsAt) }),
    ...(cycleDays !== undefined && { cycleDays: String(cycleDays) }),
    ...(days !== undefined && dayTexts(days)),
  };
}

/**
 * One change of an edit: a line of its own, or, of `days`, one per cycle day
 * that reads differently. A day the cycle gained or lost has one empty side.
 */
export function changeLines({
  field,
  previousValue,
  newValue,
}: ShiftProgramFieldChange): AuditChange[] {
  const before = programTexts({ [field]: previousValue });
  const after = programTexts({ [field]: newValue });
  return Object.keys({ ...before, ...after })
    .map((key) => ({
      field: key,
      previousValue: before[key] ?? '',
      newValue: after[key] ?? '',
    }))
    .filter((line) => line.previousValue !== line.newValue);
}
