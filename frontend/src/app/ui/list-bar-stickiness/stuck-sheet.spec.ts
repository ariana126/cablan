import { describe, expect, it } from 'vitest';

import { SheetReading, stuckSheetIndex } from './stuck-sheet';

const APP_BAR = 56;

function sheet(top: number, bottom: number): SheetReading {
  return { top, bottom, barHeight: 60 };
}

describe('stuckSheetIndex', () => {
  it('sticks nothing before the page is scrolled', () => {
    expect(stuckSheetIndex([sheet(200, 1200)], APP_BAR)).toBeNull();
  });

  it('sticks a sheet whose top has just passed under the app bar', () => {
    expect(stuckSheetIndex([sheet(55, 1200)], APP_BAR)).toBe(0);
  });

  it('does not stick a sheet exactly at the app bar', () => {
    expect(stuckSheetIndex([sheet(56, 1200)], APP_BAR)).toBeNull();
  });

  it('lets go once the bar would hang below its own sheet', () => {
    expect(stuckSheetIndex([sheet(-900, 117)], APP_BAR)).toBe(0);
    expect(stuckSheetIndex([sheet(-900, 116)], APP_BAR)).toBeNull();
    expect(stuckSheetIndex([sheet(-900, 110)], APP_BAR)).toBeNull();
  });

  it('sticks the second sheet once it is reached', () => {
    expect(stuckSheetIndex([sheet(-2000, 40), sheet(20, 900)], APP_BAR)).toBe(1);
  });

  it('prefers the later of two that qualify', () => {
    expect(stuckSheetIndex([sheet(-200, 900), sheet(-100, 900)], APP_BAR)).toBe(1);
  });

  it('sticks nothing on a page without sheets', () => {
    expect(stuckSheetIndex([], APP_BAR)).toBeNull();
  });
});
