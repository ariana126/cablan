import { TreeNodeCode } from './tree-node-code.vo';

describe('TreeNodeCode', () => {
  // What a person may set (issue #148): two digits, 01 to 99.
  describe('set by a person', () => {
    it.each(['01', '09', '10', '99'])('accepts %s', (code) => {
      expect(TreeNodeCode.fromString(code).asString()).toBe(code);
    });

    it('stores Persian and Arabic-Indic digits as English ones', () => {
      expect(TreeNodeCode.fromString('۰۵').asString()).toBe('05');
      expect(TreeNodeCode.fromString('٠٤').asString()).toBe('04');
    });

    it('trims surrounding whitespace', () => {
      expect(TreeNodeCode.fromString('  07 ').asString()).toBe('07');
    });

    it.each(['5', '00', '100', 'ABC', 'tmp-3', '', '  ', '0/1', '1a'])(
      'refuses «%s»',
      (code) => {
        expect(() => TreeNodeCode.fromString(code)).toThrow();
      },
    );

    it('is equal to the code typed with Persian digits', () => {
      expect(
        TreeNodeCode.fromString('۱۲').equals(TreeNodeCode.fromString('12')),
      ).toBe(true);
    });
  });

  describe('read from storage', () => {
    it.each(['07', 'tmp-12', '003', 'CAT6-01'])('keeps %s as it is', (code) => {
      expect(TreeNodeCode.fromStored(code).asString()).toBe(code);
    });

    it('refuses an empty code and one holding the path separator', () => {
      expect(() => TreeNodeCode.fromStored('')).toThrow();
      expect(() => TreeNodeCode.fromStored('  ')).toThrow();
      expect(() => TreeNodeCode.fromStored('02/1')).toThrow();
    });
  });

  describe('of a number', () => {
    it('is the number in two digits', () => {
      expect(TreeNodeCode.ofNumber(1).asString()).toBe('01');
      expect(TreeNodeCode.ofNumber(42).asString()).toBe('42');
    });

    it.each([0, 100, 1.5])('refuses %s', (number) => {
      expect(() => TreeNodeCode.ofNumber(number)).toThrow();
    });
  });
});
