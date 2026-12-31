import { StubShiftCalendarReader } from '@boms/application/support/stub-shift-calendar-reader';

import { ShiftWindowsResolver } from './shift-windows-resolver';

const MORNING = { date: '1403/04/01', name: 'صبح' };
const NIGHT = { date: '1403/05/01', name: 'شب' };

describe('ShiftWindowsResolver', () => {
  it('leaves a filter with no shifts as it is, without reading the calendar', async () => {
    const calendar = new StubShiftCalendarReader();
    const sut = new ShiftWindowsResolver(calendar);
    const filters = { shifts: undefined, orderNumbers: ['ORD-1'] };

    const resolved = await sut.resolve(filters);

    expect(resolved).toBe(filters);
    expect(calendar.windowsAskedFor).toEqual([]);
  });

  // `@IsOptional()` lets a `null` through the DTOs.
  it('reads a null shift list as none', async () => {
    const calendar = new StubShiftCalendarReader();
    const sut = new ShiftWindowsResolver(calendar);
    const filters = { shifts: null as unknown as undefined };

    const resolved = await sut.resolve(filters);

    expect(resolved).toBe(filters);
    expect(calendar.windowsAskedFor).toEqual([]);
  });

  it('resolves an empty shift list to no window, so that it still matches nothing', async () => {
    const calendar = new StubShiftCalendarReader();
    const sut = new ShiftWindowsResolver(calendar);

    const resolved = await sut.resolve({ shifts: [] });

    expect(resolved).toEqual({ shifts: [], registeredInWindows: [] });
  });

  it('asks the calendar once for all the shifts, keeping the other filters', async () => {
    const windows = [
      {
        start: new Date('2024-06-21T03:30:00.000Z'),
        end: new Date('2024-06-21T11:30:00.000Z'),
      },
    ];
    const calendar = new StubShiftCalendarReader(windows);
    const sut = new ShiftWindowsResolver(calendar);

    const resolved = await sut.resolve({
      shifts: [MORNING, NIGHT],
      orderNumbers: ['ORD-1'],
    });

    expect(calendar.windowsAskedFor).toEqual([[MORNING, NIGHT]]);
    expect(resolved).toEqual({
      shifts: [MORNING, NIGHT],
      orderNumbers: ['ORD-1'],
      registeredInWindows: windows,
    });
  });
});
