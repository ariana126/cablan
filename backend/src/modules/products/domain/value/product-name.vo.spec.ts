import { ProductName } from './product-name.vo';
import { TreeNodeName } from './tree-node-name.vo';

describe('ProductName', () => {
  it('a product name created from a string preserves the provided value', () => {
    const sut = ProductName.fromString('Widget');
    expect(sut.asString()).toBe('Widget');
  });

  // What an automatically named product has typed; `ProductFullName` refuses
  // it of one named by hand.
  it('an empty string is the empty name', () => {
    const sut = ProductName.fromString('');

    expect(sut.isEmpty()).toBe(true);
    expect(sut.asString()).toBe('');
  });

  it('a whitespace-only string is the empty name', () => {
    expect(ProductName.fromString(' '.repeat(3)).isEmpty()).toBe(true);
  });

  it('a name with text is not empty', () => {
    expect(ProductName.fromString('LEGRAND').isEmpty()).toBe(false);
  });

  it('surrounding whitespace is trimmed, since the name typed by hand is the full name', () => {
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

  // An automatic name is made of tree-node names, and full names are unique
  // however they came about: one normalisation for both.
  it('is normalised exactly as a tree node name is', () => {
    const typed = '  مس ۰.۴۲ ';

    expect(ProductName.fromString(typed).asString()).toBe(
      TreeNodeName.fromString(typed).asString(),
    );
  });
});
