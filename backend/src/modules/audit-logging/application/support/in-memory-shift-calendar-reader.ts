import {
  ShiftCalendarReader,
  ShiftRef,
  TimeWindow,
} from '@framework/application';

/** A calendar made of the shifts given, each with its own stretch of time. */
export class InMemoryShiftCalendarReader extends ShiftCalendarReader {
  /** What each `shiftsAt` was asked: every call loads the whole calendar. */
  readonly shiftsAskedFor: (readonly Date[])[] = [];

  constructor(
    private readonly shifts: readonly (ShiftRef & TimeWindow)[] = [],
  ) {
    super();
  }

  shiftsAt(instants: readonly Date[]): Promise<(ShiftRef | null)[]> {
    this.shiftsAskedFor.push(instants);
    return Promise.resolve(
      instants.map((instant) => {
        const shift = this.shifts.find(
          ({ start, end }) => start <= instant && instant < end,
        );
        return shift ? { date: shift.date, name: shift.name } : null;
      }),
    );
  }

  windowsOf(refs: readonly ShiftRef[]): Promise<TimeWindow[]> {
    return Promise.resolve(
      this.shifts
        .filter((shift) =>
          refs.some(
            ({ date, name }) => shift.date === date && shift.name === name,
          ),
        )
        .map(({ start, end }) => ({ start, end }))
        .toSorted((a, b) => a.start.getTime() - b.start.getTime()),
    );
  }
}
