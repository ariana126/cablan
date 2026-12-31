import { ShiftWindowsResolver } from '@boms/application/service/shift-windows-resolver';
import { StubShiftCalendarReader } from '@boms/application/support/stub-shift-calendar-reader';

export const SHIFTS = [{ date: '1403/04/01', name: 'صبح' }];

/** What the calendar of `shiftsResolvedToWindows()` answers. */
export const WINDOWS = [
  {
    start: new Date('2024-06-21T03:30:00.000Z'),
    end: new Date('2024-06-21T11:30:00.000Z'),
  },
];

/** For a handler whose test sends no shifts. */
export function noShifts(): ShiftWindowsResolver {
  return new ShiftWindowsResolver(new StubShiftCalendarReader());
}

export function shiftsResolvedToWindows(): ShiftWindowsResolver {
  return new ShiftWindowsResolver(new StubShiftCalendarReader(WINDOWS));
}
