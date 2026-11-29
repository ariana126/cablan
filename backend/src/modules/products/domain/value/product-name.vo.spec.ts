import { ProductName } from './product-name.vo';
import { TreeNodeName } from './tree-node-name.vo';

describe('ProductName', () => {
  it('a product name created from a string preserves the provided value', () => {
    const sut = ProductName.fromString('Widget');
    expect(sut.asString()).toBe('Widget');
  });

  it('an empty string is rejected', () => {
    expect(() => ProductName.fromString('')).toThrow();
  });

  it('a whitespace-only string is rejected', () => {
    expect(() => ProductName.fromString(' '.repeat(3))).toThrow();
  });

  it('surrounding whitespace is trimmed, since the name is a segment of the full name', () => {
    expect(ProductName.fromString('  کابل NYY ').asString()).toBe('کابل NYY');
  });

  it('two product names with the same value are equal', () => {
    const sut = ProductName.fromString('Widget');
    const other = ProductName.fromString('Widget');
    expect(sut.equals(other)).toBe(true);
  });

  it('two product names differing only by case are not equal', () => {
    const sut = ProductName.fromString('Widget');
    const other = ProductName.fromString('WIDGET');
    expect(sut.equals(other)).toBe(false);
  });

  it('a product name typed with Persian or Arabic-Indic digits keeps English digits and its letters', () => {
    const sut = ProductName.fromString('کابل ۴×٦');
    expect(sut.asString()).toBe('کابل 4×6');
  });

  // One normalisation for the product tree's shared namespace: a product's
  // name is the tree-node name of its node.
  it('is normalised exactly as a tree node name is, and is that name', () => {
    const typed = '  مس ۰.۴۲ ';

    expect(ProductName.fromString(typed).asString()).toBe(
      TreeNodeName.fromString(typed).asString(),
    );
    expect(
      ProductName.fromString(typed)
        .asTreeNodeName()
        .equals(TreeNodeName.fromString(typed)),
    ).toBe(true);
  });
});
