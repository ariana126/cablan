import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { registerDecorator, ValidationOptions } from 'class-validator';

/**
 * An ISO `YYYY-MM-DD` date that exists — `2026-02-30` is refused here, as a
 * 400, rather than reaching `CalendarDate.fromString` as a 500. The rule is
 * the value object's own.
 */
export function IsCalendarDate(options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    const property = propertyName.toString();
    registerDecorator({
      name: 'isCalendarDate',
      target: target.constructor,
      propertyName: property,
      options: {
        message: `${property} must be an existing date as YYYY-MM-DD`,
        ...options,
      },
      validator: {
        validate(value: unknown): boolean {
          if (typeof value !== 'string') return false;
          try {
            CalendarDate.fromString(value);
            return true;
          } catch {
            return false;
          }
        },
      },
    });
  };
}
