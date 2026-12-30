import { isCalendarDate } from '@shift-scheduling/domain/tehran-time';
import {
  isISO8601,
  registerDecorator,
  ValidationArguments,
} from 'class-validator';

/**
 * The years a date or a start may fall in. Far enough for any real one, and
 * well inside what the Jalali calendar can be worked out for.
 */
const YEARS = { from: 2000, to: 2100 };
const MS_PER_DAY = 86_400_000;
/** An instant names its zone: `…T06:00:00.000Z` or `…+03:30`. */
const WITH_ZONE = /(?:Z|[+-]\d{2}:\d{2})$/;

type Check = (value: unknown, args: ValidationArguments) => boolean;

/** A property decorator that refuses with `<property> <message>`. */
function propertyCheck(
  name: string,
  message: string,
  check: Check,
): PropertyDecorator {
  return (target, propertyKey) =>
    registerDecorator({
      name,
      target: target.constructor,
      propertyName: propertyKey.toString(),
      options: { message: `$property ${message}` },
      validator: {
        validate: (value: unknown, args: ValidationArguments) =>
          check(value, args),
      },
    });
}

const isPlausibleYear = (year: number): boolean =>
  year >= YEARS.from && year <= YEARS.to;

const isPlausibleDate = (value: unknown): value is string =>
  typeof value === 'string' &&
  isCalendarDate(value) &&
  isPlausibleYear(Number(value.slice(0, 4)));

/** A Gregorian date that exists: `2027-01-06`. */
export function IsShiftDate(): PropertyDecorator {
  return propertyCheck(
    'isShiftDate',
    `must be an existing date as YYYY-MM-DD, in years ${YEARS.from}–${YEARS.to}`,
    isPlausibleDate,
  );
}

/** The last date of a range of at most `days` dates that starts at `from`. */
export function IsWithinDaysFrom(
  from: string,
  days: number,
): PropertyDecorator {
  return propertyCheck(
    'isWithinDaysFrom',
    `must not be before ${from}, nor more than ${days} days with it`,
    (value, { object }) => {
      const start = (object as Record<string, unknown>)[from];
      // A date that is wrong by itself is refused by `IsShiftDate`.
      if (!isPlausibleDate(value) || !isPlausibleDate(start)) return true;
      const between = (Date.parse(value) - Date.parse(start)) / MS_PER_DAY;
      return between >= 0 && between < days;
    },
  );
}

/** An instant on a whole minute, since shift times have no seconds. */
export function IsMinuteInstant(): PropertyDecorator {
  return propertyCheck(
    'isMinuteInstant',
    `must be an ISO 8601 instant with its zone, on a whole minute, in years ${YEARS.from}–${YEARS.to}`,
    (value) => {
      if (
        typeof value !== 'string' ||
        !isISO8601(value, { strict: true, strictSeparator: true }) ||
        !WITH_ZONE.test(value)
      ) {
        return false;
      }
      const instant = new Date(value);
      return (
        instant.getTime() % 60_000 === 0 &&
        isPlausibleYear(instant.getUTCFullYear())
      );
    },
  );
}

/**
 * At most `max` characters as the name's value object counts them, in UTF-16.
 * `@MaxLength` counts an emoji as one, and would let through a name that then
 * fails as a 500. So would a NUL, which Postgres can't store in a text.
 */
export function IsNameUpTo(max: number): PropertyDecorator {
  return propertyCheck(
    'isNameUpTo',
    `must be a text of 1 to ${max} characters, without a NUL`,
    (value) =>
      typeof value === 'string' &&
      value.length > 0 &&
      value.length <= max &&
      !value.includes('\u0000'),
  );
}

/** A list with one item per day of the cycle whose length `property` holds. */
export function HasOneItemPer(property: string): PropertyDecorator {
  return propertyCheck(
    'hasOneItemPer',
    `must have exactly as many items as ${property}`,
    (value, { object }) =>
      Array.isArray(value) &&
      value.length === (object as Record<string, unknown>)[property],
  );
}
