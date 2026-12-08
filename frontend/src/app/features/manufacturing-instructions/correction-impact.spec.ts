import { describe, expect, it } from 'vitest';

import { RecordDependents } from '../../core/http/record-has-dependents';
import { correctionImpactSentence } from './correction-impact';

const standardBoms = (count: number, ...names: string[]): RecordDependents => ({
  kind: 'standard-bom',
  count,
  names,
});
const orders = (...names: string[]): RecordDependents => ({
  kind: 'order',
  count: names.length,
  names,
});
const dailyBoms = (...names: string[]): RecordDependents => ({
  kind: 'daily-bom',
  count: names.length,
  names,
});

describe('correctionImpactSentence', () => {
  // The plan's pinned sentence (issue #147).
  it('names the standard BOMs by count, the orders and daily BOMs by count and order number', () => {
    expect(
      correctionImpactSentence([
        standardBoms(1, 'MI-100'),
        orders('ORD-5001'),
        dailyBoms('ORD-5002', 'ORD-5003'),
      ]),
    ).toBe(
      'این اصلاح روی ۱ آنالیز استاندارد، ۱ سفارش «ORD-5001» و ۲ آنالیز روزانه «ORD-5002»، «ORD-5003» اثر می‌گذارد.',
    );
  });

  it('leaves out an order already named by one of its daily BOMs', () => {
    expect(
      correctionImpactSentence([
        standardBoms(1, 'MI-100'),
        orders('ORD-5001', 'ORD-5002'),
        dailyBoms('ORD-5002'),
      ]),
    ).toBe(
      'این اصلاح روی ۱ آنالیز استاندارد، ۱ سفارش «ORD-5001» و ۱ آنالیز روزانه «ORD-5002» اثر می‌گذارد.',
    );
  });

  it('leaves the orders part out when every order is named by a daily BOM', () => {
    expect(
      correctionImpactSentence([
        standardBoms(2, 'MI-100', 'MI-100'),
        orders('ORD-5002'),
        dailyBoms('ORD-5002'),
      ]),
    ).toBe('این اصلاح روی ۲ آنالیز استاندارد و ۱ آنالیز روزانه «ORD-5002» اثر می‌گذارد.');
  });

  it('leaves out a kind with no dependents', () => {
    expect(correctionImpactSentence([standardBoms(0), orders('ORD-5001'), dailyBoms()])).toBe(
      'این اصلاح روی ۱ سفارش «ORD-5001» اثر می‌گذارد.',
    );
  });

  it('says the parts in a fixed order, whatever order the API lists them in', () => {
    expect(correctionImpactSentence([dailyBoms('ORD-5002'), standardBoms(1, 'MI-100')])).toBe(
      'این اصلاح روی ۱ آنالیز استاندارد و ۱ آنالیز روزانه «ORD-5002» اثر می‌گذارد.',
    );
  });

  it('writes counts in Persian digits', () => {
    expect(correctionImpactSentence([standardBoms(12)])).toBe(
      'این اصلاح روی ۱۲ آنالیز استاندارد اثر می‌گذارد.',
    );
  });

  it('says nothing else is affected when nothing uses the MI any more', () => {
    expect(correctionImpactSentence([])).toBe('این اصلاح روی سابقهٔ دیگری اثر نمی‌گذارد.');
  });
});
