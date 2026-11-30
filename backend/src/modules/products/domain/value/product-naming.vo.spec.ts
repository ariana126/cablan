import { Identity } from '@framework/domain';

import { ProductFullNameEmpty } from '../exceptions/product-full-name-empty.exception';
import { ProductName } from './product-name.vo';
import { ProductNaming } from './product-naming.vo';
import { TreePath } from './tree-path.vo';

function segment(name: string, code: string) {
  return { id: Identity.new().asString(), name, code };
}

describe('ProductNaming', () => {
  const inNetworkCable = TreePath.of([
    segment('کابل شبکه', '02'),
    segment('مس', '1'),
    segment('0.52', '2'),
    segment('UTP', '3'),
  ]);

  describe('by path', () => {
    const sut = ProductNaming.path();

    it("is the path's folder names and its own closing phrase, joined by a space", () => {
      expect(
        sut.fullNameOf(inNetworkCable, ProductName.fromString('LEGRAND')),
      ).toBe('کابل شبکه مس 0.52 UTP LEGRAND');
    });

    it("is the path's folder names alone without a closing phrase", () => {
      expect(sut.fullNameOf(inNetworkCable, ProductName.fromString(''))).toBe(
        'کابل شبکه مس 0.52 UTP',
      );
    });

    it('is its own name at the root', () => {
      expect(
        sut.fullNameOf(TreePath.root(), ProductName.fromString('کابل NYY')),
      ).toBe('کابل NYY');
    });

    it('refuses an empty full name: no closing phrase at the root', () => {
      expect(() =>
        sut.fullNameOf(TreePath.root(), ProductName.fromString('')),
      ).toThrow(ProductFullNameEmpty);
    });
  });

  describe('by hand', () => {
    const sut = ProductNaming.manual();

    it('is the name typed, whole, wherever the product sits', () => {
      expect(
        sut.fullNameOf(
          inNetworkCable,
          ProductName.fromString('کابل شبکه لگراند CAT6'),
        ),
      ).toBe('کابل شبکه لگراند CAT6');
    });

    it('refuses an empty name, even in a folder', () => {
      expect(() =>
        sut.fullNameOf(inNetworkCable, ProductName.fromString('')),
      ).toThrow(ProductFullNameEmpty);
    });
  });

  it("reads 'path' and 'manual' as the two namings", () => {
    expect(ProductNaming.fromString('path').equals(ProductNaming.path())).toBe(
      true,
    );
    expect(
      ProductNaming.fromString('manual').equals(ProductNaming.manual()),
    ).toBe(true);
    expect(ProductNaming.manual().equals(ProductNaming.path())).toBe(false);
  });

  it('rejects any other naming', () => {
    expect(() => ProductNaming.fromString('folder')).toThrow();
  });
});
