import { describe, expect, it } from 'vitest';

import { lineMoneyText, quantityText, shownAdjustmentColumns } from './proforma-line-labels';
import {
  ADJUSTMENT_LINE,
  DISCOUNTED_LINES,
  goodsLine,
  PLAIN_LINES,
} from './testing/proforma-lines';

describe('shownAdjustmentColumns', () => {
  it('shows the discount alone when only a discount is used', () => {
    expect(shownAdjustmentColumns(DISCOUNTED_LINES)).toEqual(['discount']);
  });

  it('shows none when nothing is taken off or added', () => {
    expect(shownAdjustmentColumns(PLAIN_LINES)).toEqual([]);
  });

  it('shows all three in their fixed order, whichever lines use them', () => {
    const lines = [goodsLine({ fare: 1 }), goodsLine({ tax: 2 }), goodsLine({ discount: 3 })];

    expect(shownAdjustmentColumns(lines)).toEqual(['discount', 'tax', 'fare']);
  });
});

describe('quantityText', () => {
  it.each([
    ['1000', 'متر', '۱٬۰۰۰ متر'],
    ['12.5', 'متر', '۱۲٫۵ متر'],
    ['1234567.123456', 'متر', '۱٬۲۳۴٬۵۶۷٫۱۲۳۴۵۶ متر'],
    ['2500.500', 'کیلوگرم', '۲٬۵۰۰٫۵ کیلوگرم'],
    ['100.000', 'متر', '۱۰۰ متر'],
    ['1000', null, '۱٬۰۰۰'],
  ])('writes %s of %s as %s, never rounded', (quantity, unit, expected) => {
    expect(quantityText(goodsLine({ quantity, unit }))).toBe(expected);
  });

  it('writes «-» for an adjustment, which has no quantity', () => {
    expect(quantityText(ADJUSTMENT_LINE)).toBe('-');
  });
});

describe('lineMoneyText', () => {
  it.each([
    [0, '-'],
    [null, '-'],
    [5000000, '۵٬۰۰۰٬۰۰۰'],
  ])('writes %s as %s', (value, expected) => {
    expect(lineMoneyText(value)).toBe(expected);
  });
});
