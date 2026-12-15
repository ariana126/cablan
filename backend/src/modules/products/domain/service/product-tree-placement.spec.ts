import { ProductFullNameTaken } from '../exceptions/product-full-name-taken.exception';
import { ProductTreeCodeTaken } from '../exceptions/product-tree-code-taken.exception';
import { ProductTreeParentFull } from '../exceptions/product-tree-parent-full.exception';
import { ProductTreePlacement, TreeSibling } from './product-tree-placement';

const siblings = (...codes: string[]): TreeSibling[] =>
  codes.map((code) => ({ id: `node-${code}`, code }));

describe('ProductTreePlacement', () => {
  it.each([
    [[], '01'],
    [['01', '03'], '02'],
    [['02', '04'], '01'],
    [['01', '02', '03'], '04'],
    [['TMP-1', 'TMP-2'], '01'],
  ])('given %j, the smallest free code is %s', (codes, expected) => {
    expect(
      ProductTreePlacement.smallestFreeCode(
        siblings(...codes),
        null,
      ).asString(),
    ).toBe(expected);
  });

  it('refuses a 100th node, naming the full folder', () => {
    const all = Array.from({ length: 99 }, (_, index) =>
      String(index + 1).padStart(2, '0'),
    );

    expect(() =>
      ProductTreePlacement.smallestFreeCode(siblings(...all), 'folder-1'),
    ).toThrow(ProductTreeParentFull.of('folder-1'));
    expect(
      ProductTreePlacement.smallestFreeCode(
        siblings(...all.filter((code) => code !== '95')),
        'folder-1',
      ).asString(),
    ).toBe('95');
  });

  it('refuses a code another node beside it has, but not its own', () => {
    const beside = siblings('01', '02');

    expect(() =>
      ProductTreePlacement.assertCodeFree(beside, 'node-01', '02'),
    ).toThrow(ProductTreeCodeTaken.of('02'));
    expect(() =>
      ProductTreePlacement.assertCodeFree(beside, 'node-01', '01'),
    ).not.toThrow();
  });

  it('refuses a full name another product has, but not its own', () => {
    expect(() =>
      ProductTreePlacement.assertFullNameFree('کابل', { id: 'p-1' }),
    ).toThrow(ProductFullNameTaken.of('کابل'));
    expect(() =>
      ProductTreePlacement.assertFullNameFree('کابل', { id: 'p-1' }, 'p-1'),
    ).not.toThrow();
    expect(() =>
      ProductTreePlacement.assertFullNameFree('کابل', null),
    ).not.toThrow();
  });
});
