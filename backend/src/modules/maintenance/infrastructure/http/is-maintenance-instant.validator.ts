import { ValidateBy, ValidationArguments } from 'class-validator';

/**
 * The UTC years an instant may fall in: well inside what `CalendarDate` can
 * name once read as a Tehran day. A page leaves an open end at 2000 or 2100 in
 * its own zone, so these are wider than the years a date field takes.
 */
const FIRST_YEAR = 1000;
const LAST_YEAR = 9998;

function isMaintenanceInstant(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const year = new Date(value).getUTCFullYear();
  return year >= FIRST_YEAR && year <= LAST_YEAR;
}

function refusal(args?: ValidationArguments): string {
  return `${args?.property} must be an ISO instant, in years ${FIRST_YEAR}–${LAST_YEAR}`;
}

/**
 * An instant the module can place on a day. `IsISO8601` alone lets through
 * what `Date` can't read (a week date) and years `CalendarDate` refuses, each
 * of which would be a 500.
 */
export function IsMaintenanceInstant(): PropertyDecorator {
  return ValidateBy({
    name: 'isMaintenanceInstant',
    validator: { validate: isMaintenanceInstant, defaultMessage: refusal },
  });
}
