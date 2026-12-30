import { addDays } from 'date-fns-jalali';
import { map, Observable, of, switchMap } from 'rxjs';

import { toIsoCalendarDate } from '../../core/date/calendar-date';
import { formatTehranJalaliDateTime } from '../../core/date/jalali-datetime';
import { tehranWallClock } from '../../core/date/tehran-wall-clock';
import { toPersianDigits } from '../../core/i18n/persian-numerals';
import { ShiftSchedulingGateway } from '../../core/shift-scheduling/shift-scheduling-gateway';

/** With its first date this makes 62, the most one request may ask for. */
const DAYS_AHEAD = 61;

/** One shift whose end a program may start at. */
export interface StartOption {
  readonly startsAt: string;
  readonly label: string;
}

/**
 * The starts a program may choose from: the end of the current shift and of every later one for
 * about two months, or `null` while no shift is running, when any time ahead will do. An edited
 * program is left out of the calendar, as the API leaves it out when it checks the start.
 *
 * "Now" is the API's current shift, never this browser's clock. The read begins the day before that
 * shift did, because its shift day may have.
 */
export function readStartOptions(
  gateway: ShiftSchedulingGateway,
  withoutProgramId?: string,
): Observable<StartOption[] | null> {
  return gateway.currentShift().pipe(
    switchMap((current) => {
      if (current === null) {
        return of(null);
      }
      const from = addDays(tehranWallClock(current.startsAt), -1);
      const startedAt = Date.parse(current.startsAt);
      return gateway
        .days({
          from: toIsoCalendarDate(from),
          to: toIsoCalendarDate(addDays(from, DAYS_AHEAD)),
          ...(withoutProgramId === undefined ? {} : { withoutProgramId }),
        })
        .pipe(
          map((days) =>
            days.flatMap((day) =>
              day.segments
                .filter((segment) => Date.parse(segment.endsAt) > startedAt)
                .map((segment) => ({
                  startsAt: segment.endsAt,
                  label: `${segment.name} ${toPersianDigits(day.date)} (پایان: ${formatTehranJalaliDateTime(segment.endsAt)})`,
                })),
            ),
          ),
        );
    }),
  );
}
