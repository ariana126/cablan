import { describe, expect, it } from 'vitest';

import { tehranInstant, tehranWallClock } from './tehran-wall-clock';

describe('tehranInstant', () => {
  // What the Jalali pickers write for 1405/07/01 08:30: the local fields of that wall-clock time.
  const picked = new Date(2026, 8, 23, 8, 30);

  it('reads a picked date and time as Tehran wall-clock time, whatever the browser’s zone', () => {
    expect(tehranInstant(picked, 'start')).toBe('2026-09-23T05:00:00.000Z');
  });

  it('takes the whole picked minute in at the end of a range', () => {
    expect(tehranInstant(picked, 'end')).toBe('2026-09-23T05:00:59.999Z');
  });

  it('ignores the seconds the clock may carry', () => {
    expect(tehranInstant(new Date(2026, 8, 23, 8, 30, 42, 5), 'start')).toBe(
      '2026-09-23T05:00:00.000Z',
    );
  });
});

describe('tehranWallClock', () => {
  it('gives an instant’s Tehran wall-clock time as local fields, for the pickers to show', () => {
    const wall = tehranWallClock('2026-09-23T05:00:00.000Z');

    expect([
      wall.getFullYear(),
      wall.getMonth(),
      wall.getDate(),
      wall.getHours(),
      wall.getMinutes(),
    ]).toEqual([2026, 8, 23, 8, 30]);
  });

  it('round-trips through tehranInstant', () => {
    const instant = '2026-12-05T20:45:00.000Z';

    expect(tehranInstant(tehranWallClock(instant), 'start')).toBe(instant);
  });
});
