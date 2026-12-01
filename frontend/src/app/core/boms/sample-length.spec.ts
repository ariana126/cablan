import { describe, expect, it } from 'vitest';

import { isSampleLength, perMetreWeight, rescaledWeight } from './sample-length';

describe('perMetreWeight', () => {
  // The approved Gherkin's rows (issue #143), plus the two binary-float traps.
  for (const [sample, length, perMetre] of [
    [5, 25, 20],
    [5, 100, 5],
    [30, 150, 20],
    [7, 30, 23.33],
    [2, 30, 6.67],
    [0.1, 80, 0.13],
    [1.005, 100, 1.01],
  ] as const) {
    it(`gives ${perMetre} g for ${sample} g over ${length} cm, rounded half-up to 2 decimals`, () => {
      expect(perMetreWeight(sample, length)).toBe(perMetre);
    });
  }

  it('gives nothing while the length is no whole number above zero', () => {
    for (const length of [Number.NaN, 0, -10, 25.5]) {
      expect(perMetreWeight(5, length)).toBeNull();
    }
  });

  it('gives nothing while the weight is no positive number', () => {
    for (const weight of [Number.NaN, 0, -1, Number.POSITIVE_INFINITY]) {
      expect(perMetreWeight(weight, 25)).toBeNull();
    }
  });

  it('reads a weight JavaScript writes in exponent form', () => {
    expect(perMetreWeight(1e-7, 1)).toBe(0);
  });
});

describe('rescaledWeight', () => {
  it('carries a per-metre weight onto a corrected length: weight × old ÷ new', () => {
    expect(rescaledWeight(20, 25, 20)).toBe(25);
    expect(rescaledWeight(3, 50, 25)).toBe(6);
  });

  it('rounds half-up to 2 decimals without binary drift', () => {
    expect(rescaledWeight(0.1, 1, 80)).toBe(0); // 0.00125
    expect(rescaledWeight(1.005, 1, 1)).toBe(1.01);
    expect(rescaledWeight(10, 1, 3)).toBe(3.33);
  });

  it('gives nothing for an unmeasured weight or a length that is no whole number above zero', () => {
    expect(rescaledWeight(Number.NaN, 25, 20)).toBeNull();
    expect(rescaledWeight(20, 25, 0)).toBeNull();
    expect(rescaledWeight(20, 25, 2.5)).toBeNull();
  });
});

describe('isSampleLength', () => {
  it('takes whole centimetres above zero, with no upper bound', () => {
    expect(isSampleLength(1)).toBe(true);
    expect(isSampleLength(150)).toBe(true);
    expect(isSampleLength(100000)).toBe(true);
  });

  it('refuses empty, zero, negative and fractional lengths', () => {
    for (const length of [Number.NaN, 0, -10, 25.5, Number.POSITIVE_INFINITY]) {
      expect(isSampleLength(length)).toBe(false);
    }
  });
});
