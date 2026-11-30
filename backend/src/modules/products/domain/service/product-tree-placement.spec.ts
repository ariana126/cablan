import { Identity } from '@framework/domain';

import { ProductCannotHaveChildren } from '../exceptions/product-cannot-have-children.exception';
import { ProductFullNameTaken } from '../exceptions/product-full-name-taken.exception';
import { ProductTreeCodeTaken } from '../exceptions/product-tree-code-taken.exception';
import { ProductTreeNameTaken } from '../exceptions/product-tree-name-taken.exception';
import { ProductTreePlacement, TreeSibling } from './product-tree-placement';

function sibling(
  kind: TreeSibling['kind'],
  name: string | null,
  code: string,
): TreeSibling {
  return { kind, id: Identity.new().asString(), name, code };
}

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

  it('refuses a product as the parent of anything', () => {
    expect(() =>
      ProductTreePlacement.refuseAsParent({ id: 'product-1' }),
    ).toThrow(ProductCannotHaveChildren.of('product-1'));
  });
});
