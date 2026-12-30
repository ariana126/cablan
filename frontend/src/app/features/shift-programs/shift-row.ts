import { applyEach, SchemaPath, validate } from '@angular/forms/signals';
import { format } from 'date-fns-jalali';

import { toLatinDigits, toPersianDigits } from '../../core/i18n/persian-numerals';
import { AppShift } from '../../core/shift-scheduling/shift-scheduling-gateway';

/** The names the API knows as kinds of shift; any other is the visitor's own. */
export const PRESET_NAMES: readonly string[] = ['صبح', 'عصر', 'شب', 'تعطیل'];
/** «نام دلخواه» in the name's select: the name is what `customName` holds. */
export const CUSTOM_NAME = 'custom';

const CUSTOM_NAME_MAX = 50;
const CLOCK_TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** One shift as the rows edit it: a preset's word or `CUSTOM_NAME`, and times as typed. */
export interface ShiftRowModel {
  readonly name: string;
  readonly customName: string;
  readonly from: string;
  readonly to: string;
}

export const emptyShiftRow = (): ShiftRowModel => ({ name: '', customName: '', from: '', to: '' });

export function toShiftRow({ name, from, to }: AppShift): ShiftRowModel {
  const preset = PRESET_NAMES.includes(name);
  return {
    name: preset ? name : CUSTOM_NAME,
    customName: preset ? '' : name,
    from: toPersianDigits(from),
    to: toPersianDigits(to),
  };
}

/** A row the form has accepted, as the API takes it. */
export function toShift({ name, customName, from, to }: ShiftRowModel): AppShift {
  return {
    name: name === CUSTOM_NAME ? customName.trim() : name,
    from: clockTime(from) ?? '',
    to: clockTime(to) ?? '',
  };
}

/**
 * What each row must hold. Overlaps, and a shift past its day's end, are the API's to refuse.
 *
 * A shift that ends at the hour it starts is the whole day when that hour opens the day, and nothing
 * otherwise. `dayStart` gives the day's start on Tehran's clock, `null` while it isn't known.
 */
export function validateShiftRows(
  rows: SchemaPath<ShiftRowModel[]>,
  dayStart: () => Date | null,
): void {
  applyEach(rows, (row) => {
    validate(row.name, ({ value }) =>
      value() === '' ? { kind: 'required', message: 'نام شیفت را انتخاب کنید.' } : undefined,
    );
    validate(row.customName, ({ value, valueOf }) => {
      if (valueOf(row.name) !== CUSTOM_NAME) {
        return undefined;
      }
      const length = value().trim().length;
      if (length === 0) {
        return { kind: 'required', message: 'نام دلخواه را وارد کنید.' };
      }
      return length > CUSTOM_NAME_MAX
        ? { kind: 'maxLength', message: 'نام دلخواه حداکثر ۵۰ نویسه است.' }
        : undefined;
    });
    validate(row.from, ({ value }) => timeError(value(), 'ساعت شروع را وارد کنید.'));
    validate(row.to, ({ value, valueOf }) => {
      const error = timeError(value(), 'ساعت پایان را وارد کنید.');
      const start = dayStart();
      if (error !== undefined || start === null) {
        return error;
      }
      const to = clockTime(value());
      return to === clockTime(valueOf(row.from)) && to !== format(start, 'HH:mm')
        ? { kind: 'sameHour', message: 'ساعت پایان نباید با ساعت شروع یکی باشد.' }
        : undefined;
    });
  });
}

function timeError(typed: string, missing: string) {
  if (typed.trim() === '') {
    return { kind: 'required', message: missing };
  }
  return clockTime(typed) === null
    ? { kind: 'clockTime', message: 'ساعت را به شکل ۰۶:۰۰ وارد کنید.' }
    : undefined;
}

/** What was typed as `HH:mm`, or `null` when it is no time of day. */
function clockTime(typed: string): string | null {
  const match = CLOCK_TIME.exec(toLatinDigits(typed.trim()));
  return match === null ? null : `${match[1].padStart(2, '0')}:${match[2]}`;
}
