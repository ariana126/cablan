import { TreeNodeCode } from './tree-node-code.vo';

describe('TreeNodeCode', () => {
  it('keeps leading zeros', () => {
    expect(TreeNodeCode.fromString('002').asString()).toBe('002');
  });

  it('stores Persian and Arabic-Indic digits as English ones', () => {
    expect(TreeNodeCode.fromString('۰۰۱').asString()).toBe('001');
    expect(TreeNodeCode.fromString('٠٤').asString()).toBe('04');
  });

  it('trims surrounding whitespace', () => {
    expect(TreeNodeCode.fromString('  TMP-1 ').asString()).toBe('TMP-1');
  });

  it('rejects a code containing the path separator', () => {
    expect(() => TreeNodeCode.fromString('02/1')).toThrow();
  });

  it('rejects an empty or whitespace-only code', () => {
    expect(() => TreeNodeCode.fromString('')).toThrow();
    expect(() => TreeNodeCode.fromString('  ')).toThrow();
  });

  it('is equal to the code typed with Persian digits', () => {
    expect(
      TreeNodeCode.fromString('۱۲').equals(TreeNodeCode.fromString('12')),
    ).toBe(true);
  });
});
