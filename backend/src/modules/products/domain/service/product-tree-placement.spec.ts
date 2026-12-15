import { Identity } from '@framework/domain';

import { ProductCannotHaveChildren } from '../exceptions/product-cannot-have-children.exception';
import { ProductFullNameTaken } from '../exceptions/product-full-name-taken.exception';
import { ProductTreeCodeTaken } from '../exceptions/product-tree-code-taken.exception';
import { ProductTreeNameTaken } from '../exceptions/product-tree-name-taken.exception';
import { ProductTreeParentFull } from '../exceptions/product-tree-parent-full.exception';
import { ProductTreePlacement, TreeSibling } from './product-tree-placement';

function sibling(
  kind: TreeSibling['kind'],
  name: string | null,
  code: string,
): TreeSibling {
  return { kind, id: Identity.new().asString(), name, code };
}

/** A sibling per code; folders and products share the numbers. */
const coded = (...codes: string[]): TreeSibling[] =>
  codes.map((code, index) =>
    sibling(index % 2 === 0 ? 'folder' : 'product', `n${index}`, code),
  );
/** The two-digit codes `from` to `to`. */
const numbers = (from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, index) =>
    String(from + index).padStart(2, '0'),
  );

describe('ProductTreePlacement', () => {
  // A candidate has no kind: a folder or a product being placed is held to
  // the same namespace, so the four folder/product pairings come down to
  // the kind of sibling already there.
  describe.each([
    ['a folder', 'folder'],
    ['a product', 'product'],
  ] as const)('beside %s', (_, kind) => {
    it('refuses a folder or product taking its name', () => {
      const siblings = [sibling(kind, 'مس', '1')];

      expect(() =>
        ProductTreePlacement.assertFree(siblings, { name: 'مس', code: '2' }),
      ).toThrow(ProductTreeNameTaken.of('مس'));
    });

    it('refuses a folder or product taking its code', () => {
      const siblings = [sibling(kind, 'مس', '1')];

      expect(() =>
        ProductTreePlacement.assertFree(siblings, {
          name: 'آلومینیوم',
          code: '1',
        }),
      ).toThrow(ProductTreeCodeTaken.of('1'));
    });
  });

  // Issue #141: a path-named product without a closing phrase holds no name
  // in the namespace — its full name is what tells it apart.
  it('accepts a candidate holding no name beside a product holding none', () => {
    const siblings = [sibling('product', null, '1')];

    expect(() =>
      ProductTreePlacement.assertFree(siblings, { name: null, code: '2' }),
    ).not.toThrow();
  });

  it('reports the name when both the name and the code are taken, even by different siblings', () => {
    const siblings = [
      sibling('product', 'آلومینیوم', '1'),
      sibling('folder', 'مس', '2'),
    ];

    expect(() =>
      ProductTreePlacement.assertFree(siblings, { name: 'مس', code: '1' }),
    ).toThrow(ProductTreeNameTaken.of('مس'));
  });

  it('accepts a name and code no sibling has', () => {
    const siblings = [sibling('folder', 'مس', '1')];

    expect(() =>
      ProductTreePlacement.assertFree(siblings, {
        name: 'آلومینیوم',
        code: '2',
      }),
    ).not.toThrow();
  });

  it('compares names exactly, case included', () => {
    const siblings = [sibling('folder', 'Cu', '1')];

    expect(() =>
      ProductTreePlacement.assertFree(siblings, { name: 'CU', code: '2' }),
    ).not.toThrow();
  });

  it('ignores the candidate itself among the siblings', () => {
    const self = sibling('product', 'مس', '1');

    expect(() =>
      ProductTreePlacement.assertFree([self], {
        id: self.id,
        name: 'مس',
        code: '1',
      }),
    ).not.toThrow();
  });

  describe('a full name', () => {
    it('is refused when another product holds it', () => {
      expect(() =>
        ProductTreePlacement.assertFullNameFree('شبکه UTP مس', {
          id: 'other',
        }),
      ).toThrow(ProductFullNameTaken.of('شبکه UTP مس'));
    });

    it('is free when nobody holds it, or only a product it is for', () => {
      expect(() =>
        ProductTreePlacement.assertFullNameFree('شبکه UTP مس', null),
      ).not.toThrow();
      expect(() =>
        ProductTreePlacement.assertFullNameFree('شبکه UTP مس', { id: 'self' }, [
          'self',
        ]),
      ).not.toThrow();
    });
  });

  it('checks no code for a candidate keeping the one it has', () => {
    const siblings = [sibling('folder', 'مس', '01')];

    expect(() =>
      ProductTreePlacement.assertFree(siblings, { name: 'آلومینیوم' }),
    ).not.toThrow();
    expect(() =>
      ProductTreePlacement.assertFree(siblings, { name: 'مس' }),
    ).toThrow(ProductTreeNameTaken.of('مس'));
  });

  // Issue #148: the code the system gives a node placed under a parent.
  describe('the smallest free code', () => {
    it.each([
      ['01 under an empty parent', [], '01'],
      ['the gap a deleted node left', ['01', '03'], '02'],
      ['01 when it is free below the others', ['02', '04'], '01'],
      ['the next one after a full run', ['01', '02'], '03'],
      ['10 after 09', numbers(1, 9), '10'],
    ])('is %s', (_, codes, expected) => {
      expect(
        ProductTreePlacement.smallestFreeCode(coded(...codes), null).asString(),
      ).toBe(expected);
    });

    it('ignores codes that hold no number', () => {
      expect(
        ProductTreePlacement.smallestFreeCode(
          coded('tmp-1', '1', '001', 'CAT6-01', ''),
          null,
        ).asString(),
      ).toBe('01');
    });

    it('is the one left beside 98 coded nodes and any tmp ones', () => {
      const siblings = coded(
        ...numbers(1, 56),
        ...numbers(58, 99),
        'tmp-1',
        'tmp-57',
      );

      expect(
        ProductTreePlacement.smallestFreeCode(siblings, 'f-1').asString(),
      ).toBe('57');
    });

    it('is refused when all 99 are taken, naming the parent', () => {
      const siblings = coded(...numbers(1, 99));

      expect(() =>
        ProductTreePlacement.smallestFreeCode(siblings, 'f-1'),
      ).toThrow(ProductTreeParentFull.of('f-1'));
      expect(() =>
        ProductTreePlacement.smallestFreeCode(siblings, null),
      ).toThrow(ProductTreeParentFull.of(null));
    });

    it('may be the one the placed node itself has', () => {
      const siblings = coded(...numbers(1, 99));

      expect(
        ProductTreePlacement.smallestFreeCode(
          siblings,
          'f-1',
          siblings[6].id,
        ).asString(),
      ).toBe('07');
    });
  });

  it('refuses a product as the parent of anything', () => {
    expect(() =>
      ProductTreePlacement.refuseAsParent({ id: 'product-1' }),
    ).toThrow(ProductCannotHaveChildren.of('product-1'));
  });
});
