import { beforeEach, describe, expect, it } from 'vitest';

import { TopBarReveal } from './top-bar-reveal';

const MAX = 5000;

describe('TopBarReveal', () => {
  let reveal: TopBarReveal;

  beforeEach(() => {
    reveal = new TopBarReveal();
  });

  /** Feeds the readings in order and answers whether the bar is tucked after the last one. */
  function after(...tops: number[]): boolean {
    let tucked = false;
    for (const top of tops) {
      tucked = reveal.read(top, MAX);
    }
    return tucked;
  }

  it('shows the bar at the top', () => {
    expect(reveal.read(0, MAX)).toBe(false);
    expect(reveal.read(56, MAX)).toBe(false);
  });

  it('tucks it once the page has gone 8px down past the bar', () => {
    expect(after(56, 63)).toBe(false);
    expect(after(64)).toBe(true);
  });

  it('brings it back after an 8px pull up, wherever the page is', () => {
    expect(after(3000)).toBe(true);
    expect(after(2993)).toBe(true);
    expect(after(2992)).toBe(false);
  });

  it('measures the pull from the lowest point reached', () => {
    expect(after(3000, 3100, 3093)).toBe(true);
    expect(after(3092)).toBe(false);
  });

  it('does not tuck on jitter after a reveal', () => {
    expect(after(3000, 2990)).toBe(false);
    expect(after(2997)).toBe(false);
    expect(after(2998)).toBe(true);
  });

  // iOS springs past the end and back; the spring back is not a pull up.
  it('ignores a rubber-band past the end', () => {
    expect(reveal.read(5000, MAX)).toBe(true);
    reveal.read(5040, MAX);
    expect(reveal.read(5000, MAX)).toBe(true);
  });

  it('ignores a rubber-band above the top', () => {
    expect(reveal.read(-30, MAX)).toBe(false);
  });

  it('shows the bar again on the way into the top zone', () => {
    expect(after(3000)).toBe(true);
    expect(after(40)).toBe(false);
  });

  it('reset shows the bar and starts over from the top', () => {
    expect(after(3000)).toBe(true);
    reveal.reset();
    expect(after(30)).toBe(false);
  });
});
