import {
  ShiftCalendarReader,
  ShiftPreset,
  ShiftRef,
  TimeWindow,
} from '@framework/application';

/**
 * Answers every `windowsOf` with `windows`, and each preset with the shifts in
 * `presets` (none otherwise), and records what it was asked. Both are set by
 * the spec.
 */
export class StubShiftCalendarReader extends ShiftCalendarReader {
  windows: TimeWindow[] = [];
  presets: Partial<Record<ShiftPreset, ShiftRef[]>> = {};
  readonly windowsAskedFor: (readonly ShiftRef[])[] = [];
  readonly presetsAskedFor: ShiftPreset[] = [];

  shiftsAt(instants: readonly Date[]): Promise<(ShiftRef | null)[]> {
    return Promise.resolve(instants.map(() => null));
  }

  windowsOf(shifts: readonly ShiftRef[]): Promise<TimeWindow[]> {
    this.windowsAskedFor.push(shifts);
    return Promise.resolve(this.windows);
  }

  recentShifts(preset: ShiftPreset): Promise<ShiftRef[]> {
    this.presetsAskedFor.push(preset);
    return Promise.resolve([...(this.presets[preset] ?? [])]);
  }
}
