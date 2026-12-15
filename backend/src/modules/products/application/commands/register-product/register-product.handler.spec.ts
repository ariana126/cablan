import { Identity } from '@framework/domain';
import { ProductFolderNotFound } from '@products/application/exceptions';
import { productTreeWorld } from '@products/application/support/product-tree-fixtures';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { ProductCannotHaveChildren } from '@products/domain/exceptions/product-cannot-have-children.exception';
import { ProductFullNameEmpty } from '@products/domain/exceptions/product-full-name-empty.exception';
import { ProductFullNameTaken } from '@products/domain/exceptions/product-full-name-taken.exception';
import { ProductTreeNameTaken } from '@products/domain/exceptions/product-tree-name-taken.exception';
import { ProductTreeParentFull } from '@products/domain/exceptions/product-tree-parent-full.exception';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';

import { RegisterProductCommand } from './register-product.command';
import { RegisterProductHandler } from './register-product.handler';

function makeSut() {
  const world = productTreeWorld();
  const productRepository = world.products;
  const sut = new RegisterProductHandler(
    productRepository,
    world.tree,
    world.lock,
    world.unitOfWork,
  );
  return {
    ...world,
    sut,
    productRepository,
  };
}

/** A product «name» in `folderId` — the system gives it its code (issue #148). */
function registering(
  world: ReturnType<typeof makeSut>,
  name: string,
  folderId: Identity | null,
  naming: ProductNaming = ProductNaming.path(),
) {
  return new RegisterProductCommand(
    ProductName.fromString(name),
    folderId,
    naming,
  );
}

/** کابل شبکه › مس › 0.52 › UTP, the folder a network cable sits in. */
function utpFolder(world: ReturnType<typeof makeSut>) {
  const cable = world.folders.seedUnder(null, 'کابل شبکه', '02');
  const copper = world.folders.seedUnder(cable, 'مس', '1');
  const gauge = world.folders.seedUnder(copper, '0.52', '2');
  return world.folders.seedUnder(gauge, 'UTP', '3');
}

describe('RegisterProductHandler', () => {
  it("registers a new product, without a composition — its recipe is its MIs'", async () => {
    const { sut, productRepository } = makeSut();

    const result = await sut.execute(
      new RegisterProductCommand(
        ProductName.fromString('Widget'),
        null,
        ProductNaming.path(),
      ),
    );

    expect(result).toEqual({
      id: result.id,
      name: 'Widget',
      code: '01',
      folderId: null,
      fullName: 'Widget',
      fullCode: '01',
      naming: 'path',
    });
    const saved = await productRepository.get(Identity.fromString(result.id));
    expect(saved.name().asString()).toBe('Widget');
  });

  describe('in the product tree', () => {
    it('registers a product at the root as its own full name and code', async () => {
      const world = makeSut();

      const result = await world.sut.execute(
        registering(world, 'کابل NYY', null),
      );

      expect(result).toEqual(
        expect.objectContaining({
          name: 'کابل NYY',
          code: '01',
          folderId: null,
          fullName: 'کابل NYY',
          fullCode: '01',
        }),
      );
    });

    it('registers a product in a folder, with the full name and code of its path', async () => {
      const world = makeSut();
      const network = world.folders.seedUnder(null, 'شبکه', '02');
      const utp = world.folders.seedUnder(network, 'UTP', '003');

      const result = await world.sut.execute(
        registering(world, 'LEGRAND', utp.id),
      );

      expect(result).toEqual(
        expect.objectContaining({
          folderId: utp.id.asString(),
          fullName: 'شبکه UTP LEGRAND',
          fullCode: '02/003/01',
        }),
      );
      expect(world.productRepository.savedEvents).toHaveLength(1);
    });

    it('locks the children of the folder it registers in', async () => {
      const world = makeSut();
      const network = world.folders.seedUnder(null, 'شبکه', '02');

      await world.sut.execute(registering(world, 'LEGRAND', network.id));

      expect(world.lock.taken).toEqual([
        'structure:shared',
        `parent:${network.id.asString()}`,
      ]);
    });

    it('takes the tree-wide structure lock before reading anything', async () => {
      const world = makeSut();
      world.lock.refuseStructure();

      await expect(
        world.sut.execute(registering(world, 'X', Identity.new())),
      ).rejects.toThrow(RecordingProductTreeLock.REFUSED);
    });

    // Review Focus 2.
    it('refuses a name a folder beside it has, registering nothing', async () => {
      const world = makeSut();
      const network = world.folders.seedUnder(null, 'شبکه', '02');
      world.folders.seedUnder(network, 'مس', '4');

      await expect(
        world.sut.execute(registering(world, 'مس', network.id)),
      ).rejects.toThrow(ProductTreeNameTaken.of('مس'));
      expect(await world.productRepository.list()).toEqual([]);
    });

    // Issue #148: folders and products share the numbers.
    it('gives it the smallest code no folder or product beside it has', async () => {
      const world = makeSut();
      const network = world.folders.seedUnder(null, 'شبکه', '02');
      world.folders.seedUnder(network, 'مس', '01');
      world.productIn(network, 'NEXANS', '03');
      world.productIn(network, 'NYY', 'tmp-2');

      const result = await world.sut.execute(
        registering(world, 'LEGRAND', network.id),
      );

      expect(result.code).toBe('02');
    });

    it('refuses a product in a folder whose 99 codes are taken, registering nothing', async () => {
      const world = makeSut();
      const network = world.folders.seedUnder(null, 'شبکه', '02');
      world.fill(network);

      await expect(
        world.sut.execute(registering(world, 'LEGRAND', network.id)),
      ).rejects.toThrow(ProductTreeParentFull.of(network.id.asString()));
      expect(world.productRepository.savedEvents).toEqual([]);
    });

    it('reports a taken name before a full folder', async () => {
      const world = makeSut();
      const network = world.folders.seedUnder(null, 'شبکه', '02');
      world.fill(network);

      await expect(
        world.sut.execute(registering(world, 'گره 1', network.id)),
      ).rejects.toThrow(ProductTreeNameTaken.of('گره 1'));
    });

    // The similar product registered in its source's folder copies its
    // name: that is what is refused.
    it('refuses a copy of a product beside it, by its name', async () => {
      const world = makeSut();
      const network = world.folders.seedUnder(null, 'شبکه', '02');
      world.productIn(network, 'LEGRAND', '7');

      await expect(
        world.sut.execute(registering(world, 'LEGRAND', network.id)),
      ).rejects.toThrow(ProductTreeNameTaken.of('LEGRAND'));
    });

    it('refuses the full name of a product along another path', async () => {
      const world = makeSut();
      const utp = world.folders.seedUnder(null, 'شبکه UTP', '02');
      world.productIn(utp, 'مس', '4');
      const network = world.folders.seedUnder(null, 'شبکه', '03');

      await expect(
        world.sut.execute(registering(world, 'UTP مس', network.id)),
      ).rejects.toThrow(ProductFullNameTaken.of('شبکه UTP مس'));
    });

    it('refuses an unknown folder, and a product as the folder', async () => {
      const world = makeSut();
      const unknown = Identity.new();
      const product = world.productIn(null, 'کابل NYY', 'TMP-1');

      await expect(
        world.sut.execute(registering(world, 'X', unknown)),
      ).rejects.toThrow(ProductFolderNotFound.withId(unknown.asString()));
      await expect(
        world.sut.execute(registering(world, 'X', product.id)),
      ).rejects.toThrow(ProductCannotHaveChildren.of(product.id.asString()));
    });
  });

  // Issue #141: how its full name is made.
  describe('named by path or by hand', () => {
    it('registers a product named by path without a closing phrase, named by its folders alone', async () => {
      const world = makeSut();
      const utp = utpFolder(world);

      const result = await world.sut.execute(registering(world, '', utp.id));

      expect(result).toEqual(
        expect.objectContaining({
          name: '',
          naming: 'path',
          fullName: 'کابل شبکه مس 0.52 UTP',
          fullCode: '02/1/2/3/01',
        }),
      );
    });

    it('registers a product named by hand as the name typed, its full code still its path', async () => {
      const world = makeSut();
      const utp = utpFolder(world);

      const result = await world.sut.execute(
        registering(
          world,
          'کابل شبکه لگراند CAT6',
          utp.id,
          ProductNaming.manual(),
        ),
      );

      expect(result).toEqual(
        expect.objectContaining({
          name: 'کابل شبکه لگراند CAT6',
          naming: 'manual',
          folderId: utp.id.asString(),
          fullName: 'کابل شبکه لگراند CAT6',
          fullCode: '02/1/2/3/01',
        }),
      );
    });

    it('refuses a product named by path at the root without a closing phrase, registering nothing', async () => {
      const world = makeSut();

      await expect(
        world.sut.execute(registering(world, '', null)),
      ).rejects.toThrow(ProductFullNameEmpty);
      expect(await world.productRepository.list()).toEqual([]);
    });

    it('refuses a product named by hand with no name', async () => {
      const world = makeSut();
      const utp = utpFolder(world);

      await expect(
        world.sut.execute(
          registering(world, '', utp.id, ProductNaming.manual()),
        ),
      ).rejects.toThrow(ProductFullNameEmpty);
    });

    it('refuses a second product without a closing phrase in one folder by its full name, not its name', async () => {
      const world = makeSut();
      const utp = utpFolder(world);
      world.productIn(utp, '', '4');

      await expect(
        world.sut.execute(registering(world, '', utp.id)),
      ).rejects.toThrow(ProductFullNameTaken.of('کابل شبکه مس 0.52 UTP'));
    });

    it("refuses a manual name another product's full name already is", async () => {
      const world = makeSut();
      const utp = utpFolder(world);
      world.productIn(utp, 'LEGRAND', '4');

      await expect(
        world.sut.execute(
          registering(
            world,
            'کابل شبکه مس 0.52 UTP LEGRAND',
            null,
            ProductNaming.manual(),
          ),
        ),
      ).rejects.toThrow(
        ProductFullNameTaken.of('کابل شبکه مس 0.52 UTP LEGRAND'),
      );
    });

    it("refuses a manual name a sibling's own name already is", async () => {
      const world = makeSut();
      const utp = utpFolder(world);
      world.productIn(utp, 'legrand', '4');

      await expect(
        world.sut.execute(
          registering(world, 'legrand', utp.id, ProductNaming.manual()),
        ),
      ).rejects.toThrow(ProductTreeNameTaken.of('legrand'));
    });
  });
});
