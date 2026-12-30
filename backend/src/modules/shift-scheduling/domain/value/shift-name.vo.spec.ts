import { ShiftName } from './shift-name.vo';

describe('ShiftName', () => {
  it.each([
    ['صبح', 'morning'],
    ['عصر', 'evening'],
    ['شب', 'night'],
    ['تعطیل', 'closed'],
    ['  شب ', 'night'],
  ])('the word «%s» is the preset %s', (text, kind) => {
    const sut = ShiftName.of(text);

    expect(sut.kind).toBe(kind);
    expect(sut.customName).toBeUndefined();
    expect(sut.asString()).toBe(text.trim());
  });

  it('any other text is a custom name, trimmed, with Latin digits', () => {
    const sut = ShiftName.of('  شیفت ۲ ');

    expect(sut.kind).toBe('custom');
    expect(sut.customName).toBe('شیفت 2');
    expect(sut.asString()).toBe('شیفت 2');
  });

  it('a custom name has 1 to 50 characters', () => {
    expect(ShiftName.of('ا'.repeat(50)).customName).toHaveLength(50);
    expect(() => ShiftName.of('ا'.repeat(51))).toThrow('50');
    expect(() => ShiftName.of('  ')).toThrow('empty');
  });
});
