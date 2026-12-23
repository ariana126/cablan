import { describe, expect, it } from 'vitest';

import { bandLayout, BarReading } from './band-layout';

/** A one-line bar: 400px of content, 40px tall, in 960px, with the data sheet's own paddings. */
const bar: BarReading = {
  inlineSize: 960,
  contentInlineSize: 400,
  lines: [40],
  firstLineFree: 0,
  gap: 8,
  paddingInline: 16,
  paddingBlock: 12,
  border: 1,
};

describe('bandLayout', () => {
  it('is the bar as it was when the page has no actions', () => {
    expect(bandLayout(bar, null)).toEqual({
      placement: 'none',
      naturalBarHeight: 65,
      bandHeight: 65,
      actionsOffset: 0,
    });
  });

  it('puts the actions beside a bar that keeps its one line next to them', () => {
    expect(bandLayout(bar, { inlineSize: 300, blockSize: 40 })).toEqual({
      placement: 'beside',
      naturalBarHeight: 65,
      bandHeight: 65,
      actionsOffset: 12,
    });
  });

  it('grows a bar lower than the actions beside it, so they never hang over the rows', () => {
    const titleOnly = { ...bar, lines: [24] };

    expect(bandLayout(titleOnly, { inlineSize: 300, blockSize: 40 })).toEqual({
      placement: 'beside',
      naturalBarHeight: 49,
      bandHeight: 65,
      actionsOffset: 12,
    });
  });

  it('centres actions lower than the bar’s line', () => {
    const tall = { ...bar, lines: [48] };

    expect(bandLayout(tall, { inlineSize: 300, blockSize: 40 }).actionsOffset).toBe(16);
  });

  it('gives the actions a line of their own above a bar they would squeeze', () => {
    expect(bandLayout(bar, { inlineSize: 560, blockSize: 40 })).toEqual({
      placement: 'above',
      naturalBarHeight: 65,
      bandHeight: 113,
      actionsOffset: 12,
    });
  });

  it('puts them at the end of a wrapped bar’s first line when that has the room', () => {
    const titleOverFilters = {
      ...bar,
      contentInlineSize: 1300,
      lines: [24, 32],
      firstLineFree: 700,
    };

    expect(bandLayout(titleOverFilters, { inlineSize: 560, blockSize: 40 })).toEqual({
      placement: 'first-line',
      naturalBarHeight: 89,
      bandHeight: 105,
      actionsOffset: 12,
    });
  });

  it('gives them a line above when a wrapped bar’s first line is full', () => {
    const wrapped = { ...bar, contentInlineSize: 1300, lines: [40, 32] };

    expect(bandLayout(wrapped, { inlineSize: 100, blockSize: 40 })).toMatchObject({
      placement: 'above',
      naturalBarHeight: 105,
      bandHeight: 153,
    });
  });
});
