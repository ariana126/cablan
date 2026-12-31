import {
  ShiftCalendarReader,
  ShiftRef,
  TimeWindow,
} from '@framework/application';

/** Answers every `windowsOf` with the windows given, and records what it was asked. */
export class StubShiftCalendarReader extends ShiftCalendarReader {
  readonly windowsAskedFor: (readonly ShiftRef[])[] = [];

  constructor(private readonly windows: TimeWindow[] = []) {
    super();
  }

  shiftsAt(instants: readonly Date[]): Promise<(ShiftRef | null)[]> {
    return Promise.resolve(instants.map(() => null));
  }

  windowsOf(shifts: readonly ShiftRef[]): Promise<TimeWindow[]> {
    this.windowsAskedFor.push(shifts);
    return Promise.resolve(this.windows);
  }
}
