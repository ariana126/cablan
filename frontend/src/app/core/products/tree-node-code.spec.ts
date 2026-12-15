import { describe, expect, it } from 'vitest';

import { changedTreeNodeCode, compareTreeNodeCodes, isTreeNodeCode } from './tree-node-code';

describe('isTreeNodeCode', () => {
  it.each(['01', '09', '10', '99'])('accepts «%s»', (code) => {
    expect(isTreeNodeCode(code)).toBe(true);
  });

  it.each(['', '5', '00', '100', 'ABC', 'tmp-3', '02/1'])('refuses «%s»', (code) => {
    expect(isTreeNodeCode(code)).toBe(false);
  });
});

describe('changedTreeNodeCode', () => {
  it('answers nothing for a code left as it was', () => {
    expect(changedTreeNodeCode('tmp-3', 'tmp-3')).toBeUndefined();
  });

  it('reads the same code in Persian digits, or with spaces around it, as unchanged', () => {
    expect(changedTreeNodeCode(' ۰۳ ', '03')).toBeUndefined();
  });

  it('answers a new code trimmed, in Latin digits', () => {
    expect(changedTreeNodeCode(' ۰۷ ', '03')).toBe('07');
  });

  it('takes an emptied code as a change', () => {
    expect(changedTreeNodeCode('', '03')).toBe('');
  });

  it('takes an empty box as unchanged for a product that has no code', () => {
    expect(changedTreeNodeCode('', null)).toBeUndefined();
  });
});

describe('compareTreeNodeCodes', () => {
  it('puts two-digit codes first, then «tmp» ones by number, then any other code, then none', () => {
    const codes = [null, 'TMP-1', 'tmp-10', '99', 'tmp-2', '01', '003', '10'];

    expect([...codes].sort(compareTreeNodeCodes)).toEqual([
      '01',
      '10',
      '99',
      'tmp-2',
      'tmp-10',
      '003',
      'TMP-1',
      null,
    ]);
  });

  it('ties equal codes', () => {
    expect(compareTreeNodeCodes('04', '04')).toBe(0);
    expect(compareTreeNodeCodes(null, null)).toBe(0);
  });
});
