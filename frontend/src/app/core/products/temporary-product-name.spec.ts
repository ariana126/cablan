import { describe, expect, it } from 'vitest';

import { temporaryProductName, withoutStar } from './temporary-product-name';

describe('temporaryProductName', () => {
  it.each([
    ['کابل NYY', 'کابل NYY *'],
    ['کابل NYY *', 'کابل NYY *'],
    ['کابل NYY*', 'کابل NYY *'],
    ['  کابل NYY  ', 'کابل NYY *'],
    ['کابل NYY   * ', 'کابل NYY *'],
    // Only one star is the mark; the carry-over of issue #149 made such names.
    ['کابل NYY * *', 'کابل NYY * *'],
    ['کابل * مس', 'کابل * مس *'],
    // Names are stored with Latin digits.
    ['کابل ۴×٦', 'کابل 4×6 *'],
  ])('makes «%s» the stored name «%s»', (typed, stored) => {
    expect(temporaryProductName(typed)).toBe(stored);
  });

  it.each(['', '   ', '*', ' * '])('makes no name of «%s»', (typed) => {
    expect(temporaryProductName(typed)).toBe('');
  });
});

describe('withoutStar', () => {
  it.each([
    ['کابل NYY *', 'کابل NYY'],
    ['کابل NYY', 'کابل NYY'],
    ['کابل NYY * *', 'کابل NYY *'],
  ])('reads «%s» as «%s»', (name, expected) => {
    expect(withoutStar(name)).toBe(expected);
  });
});
