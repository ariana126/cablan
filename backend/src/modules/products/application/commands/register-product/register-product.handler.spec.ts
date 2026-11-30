import { Identity } from '@framework/domain';
import {
  ComponentNotRegistered,
  MaterialNotRegistered,
  ProductComponentMustHaveAtLeastOneMaterial,
  ProductFolderNotFound,
  ProductMustHaveAtLeastOneComponent,
} from '@products/application/exceptions';
import { ProductCompositionFactory } from '@products/application/service/product-composition.factory';
import { InMemoryComponentRepository } from '@products/application/support/in-memory-component-repository';
import { InMemoryMaterialRepository } from '@products/application/support/in-memory-material-repository';
import { productTreeWorld } from '@products/application/support/product-tree-fixtures';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { Component } from '@products/domain/component.aggregate';
import { ProductCannotHaveChildren } from '@products/domain/exceptions/product-cannot-have-children.exception';
import { ProductFullNameEmpty } from '@products/domain/exceptions/product-full-name-empty.exception';
import { ProductFullNameTaken } from '@products/domain/exceptions/product-full-name-taken.exception';
import { ProductTreeCodeTaken } from '@products/domain/exceptions/product-tree-code-taken.exception';
import { ProductTreeNameTaken } from '@products/domain/exceptions/product-tree-name-taken.exception';
import { Material } from '@products/domain/material.aggregate';
import { ComponentName } from '@products/domain/value/component-name.vo';
import { MaterialCode } from '@products/domain/value/material-code.vo';
import { MaterialName } from '@products/domain/value/material-name.vo';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

import { RegisterProductCommand } from './register-product.command';
import { RegisterProductHandler } from './register-product.handler';

function makeSut() {
  const world = productTreeWorld();
  const productRepository = world.products;
  const componentRepository = new InMemoryComponentRepository();
  const materialRepository = new InMemoryMaterialRepository();
  const compositionFactory = new ProductCompositionFactory(
    componentRepository,
    materialRepository,
  );
  const sut = new RegisterProductHandler(
    productRepository,
    compositionFactory,
    world.tree,
    world.lock,
    world.unitOfWork,
  );
  const registeredComponent = (name: string): Component =>
    componentRepository.seed(
      Component.register(ComponentName.fromString(name)),
    );
  const registeredMaterial = (name: string): Material =>
    materialRepository.seed(
      Material.register(
        MaterialName.fromString(name),
        MaterialCode.fromString(`RM-${name}`),
      ),
    );
  return {
    ...world,
    sut,
    productRepository,
    registeredComponent,
    registeredMaterial,
  };
}

/** A product «name», coded `code`, in `folderId`, of «Bolt»: «Steel Rod» — both registered. */
function registering(
  world: ReturnType<typeof makeSut>,
  name: string,
  code: string,
  folderId: Identity | null,
  naming: ProductNaming = ProductNaming.path(),
) {
  world.registeredComponent('Bolt');
  world.registeredMaterial('Steel Rod');
  return new RegisterProductCommand(
    ProductName.fromString(name),
    TreeNodeCode.fromString(code),
    folderId,
    [{ name: 'Bolt', materials: [{ name: 'Steel Rod' }] }],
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
  it('registers a new product, resolving its component and material to already-registered rows', async () => {
    const { sut, productRepository, registeredComponent, registeredMaterial } =
      makeSut();
    const bolt = registeredComponent('Bolt');
    const steelRod = registeredMaterial('Steel Rod');

    const result = await sut.execute(
      new RegisterProductCommand(
        ProductName.fromString('Widget'),
        TreeNodeCode.fromString('P-1'),
        null,
        [{ name: 'Bolt', materials: [{ name: 'Steel Rod' }] }],
        ProductNaming.path(),
      ),
    );

    expect(result.name).toBe('Widget');
    expect(result.components).toEqual([
      {
        id: bolt.id.asString(),
        name: 'Bolt',
        materials: [{ id: steelRod.id.asString(), name: 'Steel Rod' }],
      },
    ]);
    const saved = await productRepository.get(Identity.fromString(result.id));
    expect(saved.name().asString()).toBe('Widget');
  });

  it('rejects registering a product with no components', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(
        new RegisterProductCommand(
          ProductName.fromString('Widget'),
          TreeNodeCode.fromString('P-1'),
          null,
          [],
          ProductNaming.path(),
        ),
      ),
    ).rejects.toBeInstanceOf(ProductMustHaveAtLeastOneComponent);
  });

  it('rejects registering a product whose component has no materials', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(
        new RegisterProductCommand(
          ProductName.fromString('Widget'),
          TreeNodeCode.fromString('P-1'),
          null,
          [{ name: 'Bolt', materials: [] }],
          ProductNaming.path(),
        ),
      ),
    ).rejects.toBeInstanceOf(ProductComponentMustHaveAtLeastOneMaterial);
  });

  it('rejects registering a product with a component that is not already registered', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(
        new RegisterProductCommand(
          ProductName.fromString('Widget'),
          TreeNodeCode.fromString('P-1'),
          null,
          [{ name: 'Bolt', materials: [{ name: 'Steel Rod' }] }],
          ProductNaming.path(),
        ),
      ),
    ).rejects.toBeInstanceOf(ComponentNotRegistered);
  });

  it('rejects registering a product with a material that is not already registered', async () => {
    const { sut, registeredComponent } = makeSut();
    registeredComponent('Bolt');

    await expect(
      sut.execute(
        new RegisterProductCommand(
          ProductName.fromString('Widget'),
          TreeNodeCode.fromString('P-1'),
          null,
          [{ name: 'Bolt', materials: [{ name: 'Steel Rod' }] }],
          ProductNaming.path(),
        ),
      ),
    ).rejects.toBeInstanceOf(MaterialNotRegistered);
  });
  // The product tree.
  describe('in the product tree', () => {
    it('registers a product at the root as its own full name and code', async () => {
      const world = makeSut();

      const result = await world.sut.execute(
        registering(world, 'کابل NYY', 'TMP-1', null),
      );

      expect(result).toEqual(
        expect.objectContaining({
          name: 'کابل NYY',
          code: 'TMP-1',
          folderId: null,
          fullName: 'کابل NYY',
          fullCode: 'TMP-1',
        }),
      );
    });

    it('registers a product in a folder, with the full name and code of its path', async () => {
      const world = makeSut();
      const network = world.folders.seedUnder(null, 'شبکه', '02');
      const utp = world.folders.seedUnder(network, 'UTP', '003');

      const result = await world.sut.execute(
        registering(world, 'LEGRAND', '7', utp.id),
      );

      expect(result).toEqual(
        expect.objectContaining({
          folderId: utp.id.asString(),
          fullName: 'شبکه UTP LEGRAND',
          fullCode: '02/003/7',
        }),
      );
      expect(world.productRepository.savedEvents).toHaveLength(1);
    });

    it('locks the children of the folder it registers in', async () => {
      const world = makeSut();
      const network = world.folders.seedUnder(null, 'شبکه', '02');

      await world.sut.execute(registering(world, 'LEGRAND', '7', network.id));

      expect(world.lock.taken).toEqual([
        'structure:shared',
        `parent:${network.id.asString()}`,
      ]);
    });

    it('takes the tree-wide structure lock before reading anything', async () => {
      const world = makeSut();
      world.lock.refuseStructure();

      await expect(
        world.sut.execute(registering(world, 'X', '1', Identity.new())),
      ).rejects.toThrow(RecordingProductTreeLock.REFUSED);
    });

    // Review Focus 2.
    it('refuses a name a folder beside it has, registering nothing', async () => {
      const world = makeSut();
      const network = world.folders.seedUnder(null, 'شبکه', '02');
      world.folders.seedUnder(network, 'مس', '4');

      await expect(
        world.sut.execute(registering(world, 'مس', '5', network.id)),
      ).rejects.toThrow(ProductTreeNameTaken.of('مس'));
      expect(await world.productRepository.list()).toEqual([]);
    });

    it('refuses a code a folder beside it has', async () => {
      const world = makeSut();
      world.folders.seedUnder(null, 'شبکه', '02');

      await expect(
        world.sut.execute(registering(world, 'کابل', '02', null)),
      ).rejects.toThrow(ProductTreeCodeTaken.of('02'));
    });

    // The similar product registered in its source's folder copies its name
    // and code: the name is what is refused.
    it('refuses a copy of a product beside it, by its name first', async () => {
      const world = makeSut();
      const network = world.folders.seedUnder(null, 'شبکه', '02');
      world.productIn(network, 'LEGRAND', '7');

      await expect(
        world.sut.execute(registering(world, 'LEGRAND', '7', network.id)),
      ).rejects.toThrow(ProductTreeNameTaken.of('LEGRAND'));
    });

    it('refuses the full name of a product along another path', async () => {
      const world = makeSut();
      const utp = world.folders.seedUnder(null, 'شبکه UTP', '02');
      world.productIn(utp, 'مس', '4');
      const network = world.folders.seedUnder(null, 'شبکه', '03');

      await expect(
        world.sut.execute(registering(world, 'UTP مس', '1', network.id)),
      ).rejects.toThrow(ProductFullNameTaken.of('شبکه UTP مس'));
    });

    it('refuses an unknown folder, and a product as the folder', async () => {
      const world = makeSut();
      const unknown = Identity.new();
      const product = world.productIn(null, 'کابل NYY', 'TMP-1');

      await expect(
        world.sut.execute(registering(world, 'X', '1', unknown)),
      ).rejects.toThrow(ProductFolderNotFound.withId(unknown.asString()));
      await expect(
        world.sut.execute(registering(world, 'X', '1', product.id)),
      ).rejects.toThrow(ProductCannotHaveChildren.of(product.id.asString()));
    });
  });

  // Issue #141: how its full name is made.
  describe('named by path or by hand', () => {
    it('registers a product named by path without a closing phrase, named by its folders alone', async () => {
      const world = makeSut();
      const utp = utpFolder(world);

      const result = await world.sut.execute(
        registering(world, '', '4', utp.id),
      );

      expect(result).toEqual(
        expect.objectContaining({
          name: '',
          naming: 'path',
          fullName: 'کابل شبکه مس 0.52 UTP',
          fullCode: '02/1/2/3/4',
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
          '4',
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
          fullCode: '02/1/2/3/4',
        }),
      );
    });

    it('refuses a product named by path at the root without a closing phrase, registering nothing', async () => {
      const world = makeSut();

      await expect(
        world.sut.execute(registering(world, '', '4', null)),
      ).rejects.toThrow(ProductFullNameEmpty);
      expect(await world.productRepository.list()).toEqual([]);
    });

    it('refuses a product named by hand with no name', async () => {
      const world = makeSut();
      const utp = utpFolder(world);

      await expect(
        world.sut.execute(
          registering(world, '', '4', utp.id, ProductNaming.manual()),
        ),
      ).rejects.toThrow(ProductFullNameEmpty);
    });

    it('refuses a second product without a closing phrase in one folder by its full name, not its name', async () => {
      const world = makeSut();
      const utp = utpFolder(world);
      world.productIn(utp, '', '4');

      await expect(
        world.sut.execute(registering(world, '', '5', utp.id)),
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
            '1',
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
          registering(world, 'legrand', '5', utp.id, ProductNaming.manual()),
        ),
      ).rejects.toThrow(ProductTreeNameTaken.of('legrand'));
    });
  });
});
