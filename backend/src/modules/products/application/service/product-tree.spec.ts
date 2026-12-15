import { Identity } from '@framework/domain';
import { ProductFolderNotFound } from '@products/application/exceptions';
import { InMemoryProductFolderRepository } from '@products/application/support/in-memory-product-folder-repository';
import { InMemoryProductRepository } from '@products/application/support/in-memory-product-repository';
import { productAt } from '@products/application/support/product-tree-fixtures';
import { ProductCannotHaveChildren } from '@products/domain/exceptions/product-cannot-have-children.exception';
import { ProductFullNameTaken } from '@products/domain/exceptions/product-full-name-taken.exception';
import { ProductTreeCodeTaken } from '@products/domain/exceptions/product-tree-code-taken.exception';
import { ProductTreeNameTaken } from '@products/domain/exceptions/product-tree-name-taken.exception';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreePath } from '@products/domain/value/tree-path.vo';

import { ProductTree } from './product-tree';

function makeSut() {
  const folders = new InMemoryProductFolderRepository();
  const products = new InMemoryProductRepository();
  const sut = new ProductTree(folders, products);
  return { sut, folders, products };
}

/** «شبکه › UTP › مس › 0.42 › LEGRAND», «شبکه › UTP › مس › NEXANS», and a root product. */
function deepTree() {
  const world = makeSut();
  const { folders, products } = world;
  const network = folders.seedUnder(null, 'شبکه', '02');
  const utp = folders.seedUnder(network, 'UTP', '003');
  const copper = folders.seedUnder(utp, 'مس', '4');
  const gauge = folders.seedUnder(copper, '0.42', '001');
  const legrand = products.seed(
    productAt(folders.locationIn(gauge), 'LEGRAND', '7'),
  );
  const nexans = products.seed(
    productAt(folders.locationIn(copper), 'NEXANS', '8'),
  );
  const elsewhere = products.seed(
    productAt(TreePath.root(), 'کابل NYY', 'TMP-1'),
  );
  return { ...world, network, legrand, nexans, elsewhere };
}

describe('ProductTree', () => {
  describe('where a node placed in a folder sits', () => {
    it('is the root for no folder', async () => {
      const { sut } = makeSut();

      expect(await sut.locationIn(null)).toEqual(TreePath.root());
    });

    it("is the folder's path, the folder included", async () => {
      const { sut, folders } = makeSut();
      const network = folders.seedUnder(null, 'شبکه', '02');
      const utp = folders.seedUnder(network, 'UTP', '003');

      const location = await sut.locationIn(utp.id);

      expect(location.fullNameOf('LEGRAND')).toBe('شبکه UTP LEGRAND');
    });

    it('refuses a product as the folder', async () => {
      const { sut, products } = makeSut();
      const product = products.seed(productAt(TreePath.root(), 'کابل', '1'));

      await expect(sut.locationIn(product.id)).rejects.toThrow(
        ProductCannotHaveChildren.of(product.id.asString()),
      );
    });

    it('refuses an unknown folder', async () => {
      const { sut } = makeSut();
      const unknown = Identity.new();

      await expect(sut.locationIn(unknown)).rejects.toThrow(
        ProductFolderNotFound.withId(unknown.asString()),
      );
    });
  });

  describe('a folder by its id', () => {
    it('is the folder', async () => {
      const { sut, folders } = makeSut();
      const network = folders.seedUnder(null, 'شبکه', '02');

      expect(await sut.folderWithId(network.id)).toBe(network);
    });

    it('refuses an unknown id as a folder not found', async () => {
      const { sut } = makeSut();
      const unknown = Identity.new();

      await expect(sut.folderWithId(unknown)).rejects.toThrow(
        ProductFolderNotFound.withId(unknown.asString()),
      );
    });
  });

  // Both paths of a move from one call, so a handler cannot pair a folder
  // with another folder's origin.
  describe('the paths of a move', () => {
    it("are the folder's parent's path and the destination's", async () => {
      const { sut, folders } = makeSut();
      const network = folders.seedUnder(null, 'شبکه', '02');
      const utp = folders.seedUnder(network, 'UTP', '003');
      const power = folders.seedUnder(null, 'قدرت', '01');

      const { origin, destination } = await sut.movePaths(utp, power.id);

      expect(origin.fullName()).toBe('شبکه');
      expect(destination.fullName()).toBe('قدرت');
    });

    it('are the root for a folder at the root and for the root as destination', async () => {
      const { sut, folders } = makeSut();
      const network = folders.seedUnder(null, 'شبکه', '02');

      const { origin, destination } = await sut.movePaths(network, null);

      expect(origin).toEqual(TreePath.root());
      expect(destination).toEqual(TreePath.root());
    });

    it('refuse a product as the destination', async () => {
      const { sut, folders, products } = makeSut();
      const network = folders.seedUnder(null, 'شبکه', '02');
      const product = products.seed(productAt(TreePath.root(), 'کابل', '1'));

      await expect(sut.movePaths(network, product.id)).rejects.toBeInstanceOf(
        ProductCannotHaveChildren,
      );
    });
  });

  describe('whether a name and code are free under a parent', () => {
    it('refuses a product beside a folder of that name, and a folder beside a product of that code', async () => {
      const { sut, folders, products } = makeSut();
      const network = folders.seedUnder(null, 'شبکه', '02');
      folders.seedUnder(network, 'مس', '4');
      products.seed(productAt(folders.locationIn(network), 'آلومینیوم', '5'));

      await expect(
        sut.assertFree(network.id, { name: 'مس', code: '9' }),
      ).rejects.toThrow(ProductTreeNameTaken.of('مس'));
      await expect(
        sut.assertFree(network.id, { name: 'برنج', code: '5' }),
      ).rejects.toThrow(ProductTreeCodeTaken.of('5'));
    });

    it('accepts a name and code taken only in another branch', async () => {
      const { sut, folders } = makeSut();
      const network = folders.seedUnder(null, 'شبکه', '02');
      const power = folders.seedUnder(null, 'قدرت', '01');
      folders.seedUnder(power, 'مس', '4');

      await expect(
        sut.assertFree(network.id, { name: 'مس', code: '4' }),
      ).resolves.toBeUndefined();
    });

    it('checks the root among the nodes at the root', async () => {
      const { sut, products } = makeSut();
      products.seed(productAt(TreePath.root(), 'کابل NYY', 'TMP-1'));

      await expect(
        sut.assertFree(null, { name: 'کابل NYY', code: 'X' }),
      ).rejects.toBeInstanceOf(ProductTreeNameTaken);
    });
  });

  // Issue #148.
  describe('the code of a node placed under a parent', () => {
    it('is the smallest no folder or product there has, its name checked first', async () => {
      const { sut, folders, products } = makeSut();
      const network = folders.seedUnder(null, 'شبکه', '02');
      folders.seedUnder(network, 'مس', '01');
      products.seed(productAt(folders.locationIn(network), 'NYY', '02'));

      const code = await sut.codeFor(network.id, { name: 'LEGRAND' });

      expect(code.asString()).toBe('03');
      await expect(sut.codeFor(network.id, { name: 'مس' })).rejects.toThrow(
        ProductTreeNameTaken.of('مس'),
      );
    });
  });

  describe('whether a full name is free', () => {
    it("refuses another product's full name, even reached through another path", async () => {
      const { sut, folders, products } = makeSut();
      const network = folders.seedUnder(null, 'شبکه UTP', '02');
      products.seed(productAt(folders.locationIn(network), 'مس', '4'));

      await expect(sut.assertFullNameFree('شبکه UTP مس')).rejects.toThrow(
        ProductFullNameTaken.of('شبکه UTP مس'),
      );
    });

    it("accepts the product's own full name", async () => {
      const { sut, products } = makeSut();
      const product = products.seed(productAt(TreePath.root(), 'کابل', '1'));

      await expect(
        sut.assertFullNameFree('کابل', [product.id]),
      ).resolves.toBeUndefined();
    });
  });

  // Review Focus 3, in memory: a folder three levels above two products.
  describe('the products below a folder, at the paths it will give them', () => {
    it('gives each product below, at any depth, the full name and code under the folder as it will be', async () => {
      const { sut, network, legrand, nexans } = deepTree();
      const renamed = TreePath.root().extendedWith({
        ...network.asSegment(),
        name: 'شبکه‌ها',
        code: '03',
      });

      const relocations = await sut.relocationsBelow(network.id, renamed);

      expect(
        relocations.map((relocation) => ({
          id: relocation.product.id.asString(),
          fullName: relocation.fullName,
          fullCode: relocation.fullCode,
        })),
      ).toEqual(
        expect.arrayContaining([
          {
            id: nexans.id.asString(),
            fullName: 'شبکه‌ها UTP مس NEXANS',
            fullCode: '03/003/4/8',
          },
          {
            id: legrand.id.asString(),
            fullName: 'شبکه‌ها UTP مس 0.42 LEGRAND',
            fullCode: '03/003/4/001/7',
          },
        ]),
      );
      expect(relocations).toHaveLength(2);
    });

    it('changes no product while answering', async () => {
      const { sut, network, legrand } = deepTree();

      await sut.relocationsBelow(
        network.id,
        TreePath.root().extendedWith({ ...network.asSegment(), name: 'X' }),
      );

      expect(legrand.fullName()).toBe('شبکه UTP مس 0.42 LEGRAND');
    });

    it('refuses relocations taking the full name of a product elsewhere', async () => {
      const { sut, network } = deepTree();
      const relocations = await sut.relocationsBelow(
        network.id,
        TreePath.root().extendedWith({
          ...network.asSegment(),
          name: 'کابل',
        }),
      );
      const clashing = [
        ...relocations,
        { ...relocations[0], fullName: 'کابل NYY' },
      ];

      await expect(sut.assertFullNamesFree(clashing)).rejects.toThrow(
        ProductFullNameTaken.of('کابل NYY'),
      );
    });

    it('accepts a relocation taking the full name another product below is leaving', async () => {
      const { sut, folders, network, legrand, nexans } = deepTree();
      const relocations = await sut.relocationsBelow(
        network.id,
        folders.locationIn(network),
      );
      // Each takes the full name the other is leaving.
      const swapped = relocations.map((relocation) =>
        relocation.product.id.equals(nexans.id)
          ? { ...relocation, fullName: legrand.fullName() }
          : { ...relocation, fullName: nexans.fullName() },
      );

      await expect(sut.assertFullNamesFree(swapped)).resolves.toBeUndefined();
    });

    // Issue #141.
    it('leaves a product named by hand below its full name; only its full code follows', async () => {
      const { sut, folders, products, network } = deepTree();
      const manual = products.seed(
        productAt(
          folders.locationIn(network),
          'کابل لگراند',
          '9',
          ProductNaming.manual(),
        ),
      );

      const relocations = await sut.relocationsBelow(
        network.id,
        TreePath.root().extendedWith({
          ...network.asSegment(),
          name: 'شبکه‌ها',
          code: '03',
        }),
      );

      expect(
        relocations.find((relocation) =>
          relocation.product.id.equals(manual.id),
        ),
      ).toEqual(
        expect.objectContaining({ fullName: 'کابل لگراند', fullCode: '03/9' }),
      );
    });

    it('refuses a relocation taking the full name a product named by hand below keeps', async () => {
      const { sut, folders, products, network } = deepTree();
      products.seed(
        productAt(
          folders.locationIn(network),
          'شبکه‌ها UTP مس NEXANS',
          '9',
          ProductNaming.manual(),
        ),
      );
      const relocations = await sut.relocationsBelow(
        network.id,
        TreePath.root().extendedWith({
          ...network.asSegment(),
          name: 'شبکه‌ها',
        }),
      );

      await expect(sut.assertFullNamesFree(relocations)).rejects.toThrow(
        ProductFullNameTaken.of('شبکه‌ها UTP مس NEXANS'),
      );
    });
  });
});
