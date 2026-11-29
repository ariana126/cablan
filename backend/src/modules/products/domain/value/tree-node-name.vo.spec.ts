import { TreeNodeName } from './tree-node-name.vo';

describe('TreeNodeName', () => {
  it('trims surrounding whitespace and keeps inner text as typed', () => {
    expect(TreeNodeName.fromString('  شبکه  UTP ').asString()).toBe(
      'شبکه  UTP',
    );
  });

  it('stores Persian digits as English ones', () => {
    expect(TreeNodeName.fromString('مس ۰.۴۲').asString()).toBe('مس 0.42');
  });

  it('rejects an empty or whitespace-only name', () => {
    expect(() => TreeNodeName.fromString('')).toThrow();
    expect(() => TreeNodeName.fromString(' '.repeat(3))).toThrow();
  });
});
