import { describe, expect, it } from 'vitest';

import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { groupDigits } from './grouped-digits';

describe('groupDigits', () => {
  it('groups Latin digits in threes, in Persian', () => {
    expect(groupDigits('125000000', 9)).toEqual({ text: '۱۲۵٬۰۰۰٬۰۰۰', caret: 11 });
  });

  it('regroups Persian, Arabic-Indic and already grouped input', () => {
    expect(groupDigits('۱۲۵۰۰۰۰', 7).text).toBe('۱٬۲۵۰٬۰۰۰');
    expect(groupDigits('١٢٣٤', 4).text).toBe('۱٬۲۳۴');
    expect(groupDigits('1,250,000', 9).text).toBe('۱٬۲۵۰٬۰۰۰');
    expect(groupDigits('1 250 000', 9).text).toBe('۱٬۲۵۰٬۰۰۰');
  });

  it('agrees with formatPersianNumber for whole numbers', () => {
    for (const number of [0, 7, 999, 1000, 7000000, 125000000, 1234567890123]) {
      expect(groupDigits(String(number), 0).text).toBe(formatPersianNumber(number));
    }
  });

  it('keeps the caret after the same number of digits', () => {
    expect(groupDigits('۱۲۳۴۵', 4)).toEqual({ text: '۱۲٬۳۴۵', caret: 5 });
    // Three characters in, two of them digits: the separator doesn't count.
    expect(groupDigits('۱٬۲۳۴', 3)).toEqual({ text: '۱٬۲۳۴', caret: 3 });
    expect(groupDigits('۱۲۳۴', 0)).toEqual({ text: '۱٬۲۳۴', caret: 0 });
  });

  it('leaves non-numeric text and its caret as typed', () => {
    for (const text of ['12.5', '-5', 'دوازده', '۱۲a']) {
      expect(groupDigits(text, 2)).toEqual({ text, caret: 2 });
    }
  });

  it('returns empty for empty or separators only', () => {
    expect(groupDigits('', 0)).toEqual({ text: '', caret: 0 });
    expect(groupDigits(' ٬ ', 2)).toEqual({ text: '', caret: 0 });
  });

  it('keeps leading zeros and long numbers digit for digit', () => {
    expect(groupDigits('007', 3).text).toBe('۰۰۷');
    expect(groupDigits('12345678901234567890', 20).text).toBe('۱۲٬۳۴۵٬۶۷۸٬۹۰۱٬۲۳۴٬۵۶۷٬۸۹۰');
  });
});
