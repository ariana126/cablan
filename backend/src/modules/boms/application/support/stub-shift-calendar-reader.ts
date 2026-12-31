import {
  ShiftCalendarReader,
  ShiftPreset,
  ShiftRef,
  TimeWindow,
} from '@framework/application';

/**
 * Answers every `windowsOf` with the windows given, and records what it was
 * asked; answers each preset with the shifts given for it, none otherwise.
 */
export class StubShiftCalendarReader extends ShiftCalendarReader {
  readonly windowsAskedFor: (readonly ShiftRef[])[] = [];

  constructor(
    private readonly windows: TimeWindow[] = [],
    private readonly presets: Partial<
      Record<ShiftPreset, readonly ShiftRef[]>
    > = {},
  ) {
    super();
  }

  shiftsAt(instants: readonly Date[]): Promise<(ShiftRef | null)[]> {
    return Promise.resolve(instants.map(() => null));
  }

  windowsOf(shifts: readonly ShiftRef[]): Promise<TimeWindow[]> {
    this.windowsAskedFor.push(shifts);
    return Promise.resolve(this.windows);
  }

  recentShifts(preset: ShiftPreset): Promise<ShiftRef[]> {
    return Promise.resolve([...(this.presets[preset] ?? [])]);
  }
}
