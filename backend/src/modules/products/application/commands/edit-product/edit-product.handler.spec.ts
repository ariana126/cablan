import {
  ApplyToRelatedRecords,
  RecordDependencies,
  RecordHasDependents,
} from '@framework/application';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { StubCompositionChangePropagator } from '@framework/application/support/stub-composition-change-propagator';
import { StubCompositionOrderPropagator } from '@framework/application/support/stub-composition-order-propagator';
import { StubCorrectionPropagator } from '@framework/application/support/stub-correction-propagator';
import { StubDependentsProbe } from '@framework/application/support/stub-dependents-probe';
import { EntityNotFound, Identity, Role } from '@framework/domain';
import {
  ComponentNotRegistered,
  MaterialNotRegistered,
  ProductComponentMustHaveAtLeastOneMaterial,
  ProductCompositionEntryNotFound,
  ProductFolderNotFound,
  ProductMoveNotPermitted,
  ProductMustHaveAtLeastOneComponent,
} from '@products/application/exceptions';
import { ProductCompositionFactory } from '@products/application/service/product-composition.factory';
import { ProductTree } from '@products/application/service/product-tree';
import { InMemoryComponentRepository } from '@products/application/support/in-memory-component-repository';
import { InMemoryMaterialRepository } from '@products/application/support/in-memory-material-repository';
import { InMemoryProductFolderRepository } from '@products/application/support/in-memory-product-folder-repository';
import { InMemoryProductRepository } from '@products/application/support/in-memory-product-repository';
import { LockObservingProbe } from '@products/application/support/lock-observing-probe';
import { productAt } from '@products/application/support/product-tree-fixtures';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { Component } from '@products/domain/component.aggregate';
import { ProductCompositionCorrected } from '@products/domain/events/product-composition-corrected.event';
import { ProductMoved } from '@products/domain/events/product-moved.event';
import { ProductRenamed } from '@products/domain/events/product-renamed.event';
import { ProductCannotHaveChildren } from '@products/domain/exceptions/product-cannot-have-children.exception';
import { ProductCompositionDuplicateEntry } from '@products/domain/exceptions/product-composition-duplicate-entry.exception';
import { ProductFullNameEmpty } from '@products/domain/exceptions/product-full-name-empty.exception';
import { ProductFullNameTaken } from '@products/domain/exceptions/product-full-name-taken.exception';
import { ProductTreeCodeTaken } from '@products/domain/exceptions/product-tree-code-taken.exception';
import { ProductTreeNameTaken } from '@products/domain/exceptions/product-tree-name-taken.exception';
import { Material } from '@products/domain/material.aggregate';
import { Product } from '@products/domain/product.aggregate';
import { ComponentName } from '@products/domain/value/component-name.vo';
import { MaterialCode } from '@products/domain/value/material-code.vo';
import { MaterialName } from '@products/domain/value/material-name.vo';
import { ProductComponentLine } from '@products/domain/value/product-component-line.vo';
import { ProductMaterialLine } from '@products/domain/value/product-material-line.vo';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreePath } from '@products/domain/value/tree-path.vo';

import { EditProductComponentInput } from '../product-component.input';
import { EditProductCommand } from './edit-product.command';
import { EditProductHandler } from './edit-product.handler';

function makeSut() {
  const productRepository = new InMemoryProductRepository();
  const folders = new InMemoryProductFolderRepository();
  const lock = new RecordingProductTreeLock();
  const componentRepository = new InMemoryComponentRepository();
  const materialRepository = new InMemoryMaterialRepository();
  const compositionFactory = new ProductCompositionFactory(
    componentRepository,
    materialRepository,
  );
  const probe = new StubDependentsProbe();
  const lockObserver = new LockObservingProbe(productRepository);
  const propagator = new StubCorrectionPropagator();
  const orderPropagator = new StubCompositionOrderPropagator();
  const changePropagator = new StubCompositionChangePropagator();
  const sut = new EditProductHandler(
    productRepository,
    compositionFactory,
    new ProductTree(folders, productRepository),
    lock,
    new RecordDependencies(
      [probe, lockObserver],
      [propagator],
      [orderPropagator],
      [changePropagator],
    ),
    new ImmediateUnitOfWork(),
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
    sut,
    productRepository,
    folders,
    lock,
    lockObserver,
    registeredComponent,
    registeredMaterial,
    probe,
    propagator,
    orderPropagator,
    changePropagator,
  };
}

// The seeded product's "Bolt"/"Steel Rod" lines carry fresh ids that are not
// registered as a `Component`/`Material`, so any attempt to re-resolve them by
// name throws ComponentNotRegistered/MaterialNotRegistered.
function seedProduct(
  productRepository: InMemoryProductRepository,
  name: string,
): Product {
  return productRepository.seed(
    Product.register(
      ProductName.fromString(name),
      TreeNodeCode.fromString(`P-${name}`),
      TreePath.root(),
      [
        ProductComponentLine.of(Identity.new(), 'Bolt', [
          ProductMaterialLine.of(Identity.new(), 'Steel Rod'),
        ]),
      ],
      ProductNaming.path(),
    ),
  );
}

function referenced() {
  const world = makeSut();
  const product = seedProduct(world.productRepository, 'Widget');
  world.probe.given({ type: 'Product', id: product.id.asString() }, [
    { kind: 'standard-bom', name: 'MI-100' },
  ]);
  return { ...world, product };
}

/** «کابل»: «هادی، عایق، روکش», referenced by a standard BOM (issue #122). */
function cableInUse() {
  const world = makeSut();
  const product = world.productRepository.seed(
    Product.register(
      ProductName.fromString('کابل'),
      TreeNodeCode.fromString('P-1'),
      TreePath.root(),
      [
        ProductComponentLine.of(Identity.new(), 'هادی', [
          ProductMaterialLine.of(Identity.new(), 'مس'),
        ]),
        ProductComponentLine.of(Identity.new(), 'عایق', [
          ProductMaterialLine.of(Identity.new(), 'PVC'),
        ]),
        ProductComponentLine.of(Identity.new(), 'روکش', [
          ProductMaterialLine.of(Identity.new(), 'PE'),
        ]),
      ],
      ProductNaming.path(),
    ),
  );
  world.probe.given({ type: 'Product', id: product.id.asString() }, [
    { kind: 'standard-bom', name: 'MI-100' },
  ]);
  const [conductor, insulation, sheath] = product.components();
  return { ...world, product, conductor, insulation, sheath };
}

/** What a client resends for a line it keeps: the ids it was given. */
function resent(line: ProductComponentLine): EditProductComponentInput {
  return {
    id: line.componentId().asString(),
    name: line.name(),
    materials: line.materials().map((material) => ({
      id: material.materialId().asString(),
      name: material.name(),
    })),
  };
}

function namesOf(product: Product): string[] {
  return product.components().map((component) => component.name());
}

/** «کابل NYY»: مغزی (مس), روکش (PVC), all registered; MI-100 and MI-200 use it. */
function nyyInUse() {
  const world = makeSut();
  const core = world.registeredComponent('مغزی');
  const sheath = world.registeredComponent('روکش');
  const copper = world.registeredMaterial('مس');
  const pvc = world.registeredMaterial('PVC');
  const product = world.productRepository.seed(
    Product.register(
      ProductName.fromString('کابل NYY'),
      TreeNodeCode.fromString('P-1'),
      TreePath.root(),
      [
        ProductComponentLine.of(core.id, 'مغزی', [
          ProductMaterialLine.of(copper.id, 'مس'),
        ]),
        ProductComponentLine.of(sheath.id, 'روکش', [
          ProductMaterialLine.of(pvc.id, 'PVC'),
        ]),
      ],
      ProductNaming.path(),
    ),
  );
  const reference = {
    type: 'Product' as const,
    id: product.id.asString(),
  };
  world.probe.given(reference, [
    { kind: 'standard-bom', name: 'MI-100' },
    { kind: 'standard-bom', name: 'MI-200' },
  ]);
  const coreEntry = (
    ...extra: EditProductComponentInput['materials']
  ): EditProductComponentInput => ({
    id: core.id.asString(),
    name: 'مغزی',
    materials: [{ id: copper.id.asString(), name: 'مس' }, ...extra],
  });
  const sheathEntry = (): EditProductComponentInput => ({
    id: sheath.id.asString(),
    name: 'روکش',
    materials: [{ id: pvc.id.asString(), name: 'PVC' }],
  });
  return {
    ...world,
    product,
    reference,
    core,
    sheath,
    copper,
    pvc,
    coreEntry,
    sheathEntry,
  };
}

// The product tree's cases.
/** «شبکه › UTP › LEGRAND» (code 7) and an empty «قدرت». */
function placed() {
  const world = makeSut();
  const network = world.folders.seedUnder(null, 'شبکه', '02');
  const utp = world.folders.seedUnder(network, 'UTP', '003');
  const power = world.folders.seedUnder(null, 'قدرت', '01');
  const product = world.productRepository.seed(
    productAt(world.folders.locationIn(utp), 'LEGRAND', '7'),
  );
  const inUse = () =>
    world.probe.given({ type: 'Product', id: product.id.asString() }, [
      { kind: 'standard-bom', name: 'MI-100' },
    ]);
  return { ...world, network, utp, power, product, inUse };
}
/** `placed()`, its «UTP» also holding a product named by hand «کابل لگراند» (code 8). */
function placedManually() {
  const world = placed();
  const manual = world.productRepository.seed(
    productAt(
      world.folders.locationIn(world.utp),
      'کابل لگراند',
      '8',
      ProductNaming.manual(),
    ),
  );
  const manualInUse = () =>
    world.probe.given({ type: 'Product', id: manual.id.asString() }, [
      { kind: 'standard-bom', name: 'MI-200' },
    ]);
  return { ...world, manual, manualInUse };
}
/** Only the System Admin is granted a correction; anyone else is Management. */
const editorOf = (changes: {
  applyToRelatedRecords?: ApplyToRelatedRecords;
}): Role =>
  changes.applyToRelatedRecords?.isGranted()
    ? Role.SystemAdmin
    : Role.Management;
const treeEdit = (
  product: Product,
  changes: {
    name?: string;
    code?: string;
    folderId?: Identity | null;
    applyToRelatedRecords?: ApplyToRelatedRecords;
    /**
     * Who edits it: only the System Admin moves a product (issue #137).
     * Unless given, `editorOf` the correction asked for.
     */
    editorRole?: Role | null;
    /** Issue #141: absent keeps its naming. */
    naming?: 'path' | 'manual';
  },
) =>
  new EditProductCommand(
    product.id,
    'editorRole' in changes ? changes.editorRole : editorOf(changes),
    changes.name === undefined
      ? undefined
      : ProductName.fromString(changes.name),
    undefined,
    changes.applyToRelatedRecords,
    changes.code === undefined
      ? undefined
      : TreeNodeCode.fromString(changes.code),
    changes.folderId,
    changes.naming === undefined
      ? undefined
      : ProductNaming.fromString(changes.naming),
  );
const systemAdminsTreeCorrection = () =>
  ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true);

describe('EditProductHandler', () => {
  it('refuses renaming a product a standard BOM references, leaving it unchanged', async () => {
    const { sut, productRepository, probe } = makeSut();
    const product = seedProduct(productRepository, 'Widget');
    probe.given({ type: 'Product', id: product.id.asString() }, [
      { kind: 'standard-bom', name: 'MI-100' },
    ]);

    await expect(
      sut.execute(
        new EditProductCommand(
          product.id,
          Role.Management,
          ProductName.fromString('Gadget'),
        ),
      ),
    ).rejects.toBeInstanceOf(RecordHasDependents);
    const kept = await productRepository.get(product.id);
    expect(kept.name().asString()).toBe('Widget');
  });

  it('refuses changing the composition of a product a standard BOM references', async () => {
    const {
      sut,
      productRepository,
      registeredComponent,
      registeredMaterial,
      probe,
    } = makeSut();
    const product = seedProduct(productRepository, 'Widget');
    const originalComponents = product.components();
    registeredComponent('Nut');
    registeredMaterial('Copper Wire');
    probe.given({ type: 'Product', id: product.id.asString() }, [
      { kind: 'standard-bom', name: 'MI-100' },
    ]);

    await expect(
      sut.execute(
        new EditProductCommand(product.id, Role.Management, undefined, [
          { name: 'Nut', materials: [{ name: 'Copper Wire' }] },
        ]),
      ),
    ).rejects.toBeInstanceOf(RecordHasDependents);
    const kept = await productRepository.get(product.id);
    expect(kept.components()).toEqual(originalComponents);
  });

  it('renames a product, leaving its components untouched', async () => {
    const { sut, productRepository } = makeSut();
    const product = seedProduct(productRepository, 'Widget');
    const originalComponents = product.components();

    await sut.execute(
      new EditProductCommand(
        product.id,
        Role.Management,
        ProductName.fromString('Gadget'),
      ),
    );

    const saved = await productRepository.get(product.id);
    expect(saved.name().asString()).toBe('Gadget');
    expect(saved.components()).toEqual(originalComponents);
  });

  it("replaces a product's components with newly resolved ones, leaving its name untouched", async () => {
    const { sut, productRepository, registeredComponent, registeredMaterial } =
      makeSut();
    const product = seedProduct(productRepository, 'Widget');
    const nut = registeredComponent('Nut');
    registeredMaterial('Copper Wire');

    await sut.execute(
      new EditProductCommand(product.id, Role.Management, undefined, [
        { name: 'Nut', materials: [{ name: 'Copper Wire' }] },
      ]),
    );

    const saved = await productRepository.get(product.id);
    expect(saved.name().asString()).toBe('Widget');
    expect(saved.components()).toHaveLength(1);
    expect(saved.components()[0].componentId().asString()).toBe(
      nut.id.asString(),
    );
    expect(saved.components()[0].name()).toBe('Nut');
  });

  it('rejects editing a product to have no components', async () => {
    const { sut, productRepository } = makeSut();
    const product = seedProduct(productRepository, 'Widget');

    await expect(
      sut.execute(
        new EditProductCommand(product.id, Role.Management, undefined, []),
      ),
    ).rejects.toBeInstanceOf(ProductMustHaveAtLeastOneComponent);
  });

  it('rejects editing a product so that a component has no materials', async () => {
    const { sut, productRepository } = makeSut();
    const product = seedProduct(productRepository, 'Widget');

    await expect(
      sut.execute(
        new EditProductCommand(product.id, Role.Management, undefined, [
          { name: 'Nut', materials: [] },
        ]),
      ),
    ).rejects.toBeInstanceOf(ProductComponentMustHaveAtLeastOneMaterial);
  });

  it('rejects editing a product that does not exist', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(
        new EditProductCommand(
          Identity.new(),
          Role.Management,
          ProductName.fromString('Widget'),
        ),
      ),
    ).rejects.toBeInstanceOf(EntityNotFound);
  });

  it('renames a product while resending its unchanged component and material by id, resolving nothing new', async () => {
    // Nothing is registered: succeeding proves no name was resolved.
    const { sut, productRepository } = makeSut();
    const product = seedProduct(productRepository, 'Widget');
    const existingComponent = product.components()[0];
    const existingMaterial = existingComponent.materials()[0];

    await sut.execute(
      new EditProductCommand(
        product.id,
        Role.Management,
        ProductName.fromString('Gadget'),
        [
          {
            id: existingComponent.componentId().asString(),
            name: existingComponent.name(),
            materials: [
              {
                id: existingMaterial.materialId().asString(),
                name: existingMaterial.name(),
              },
            ],
          },
        ],
      ),
    );

    const saved = await productRepository.get(product.id);
    expect(saved.name().asString()).toBe('Gadget');
    expect(saved.components()).toEqual([existingComponent]);
  });

  it('adds a new material to an existing component referenced by id, resolving only the new material', async () => {
    const { sut, productRepository, registeredMaterial } = makeSut();
    const copperWire = registeredMaterial('Copper Wire');
    const product = seedProduct(productRepository, 'Widget');
    const existingComponent = product.components()[0];
    const existingMaterial = existingComponent.materials()[0];

    await sut.execute(
      new EditProductCommand(product.id, Role.Management, undefined, [
        {
          id: existingComponent.componentId().asString(),
          name: existingComponent.name(),
          materials: [
            {
              id: existingMaterial.materialId().asString(),
              name: existingMaterial.name(),
            },
            { name: 'Copper Wire' },
          ],
        },
      ]),
    );

    const saved = await productRepository.get(product.id);
    expect(saved.components()).toHaveLength(1);
    expect(saved.components()[0].componentId()).toEqual(
      existingComponent.componentId(),
    );
    expect(saved.components()[0].materials()).toHaveLength(2);
    expect(saved.components()[0].materials()[0]).toEqual(existingMaterial);
    expect(saved.components()[0].materials()[1].name()).toBe('Copper Wire');
    expect(saved.components()[0].materials()[1].materialId().asString()).toBe(
      copperWire.id.asString(),
    );
  });

  it("rejects a component id that isn't part of this product's current composition", async () => {
    const { sut, productRepository } = makeSut();
    const product = seedProduct(productRepository, 'Widget');

    await expect(
      sut.execute(
        new EditProductCommand(product.id, Role.Management, undefined, [
          {
            id: Identity.new().asString(),
            name: 'Bolt',
            materials: [{ name: 'Steel Rod' }],
          },
        ]),
      ),
    ).rejects.toBeInstanceOf(ProductCompositionEntryNotFound);
  });

  it("rejects a material id that isn't part of the referenced component's current materials", async () => {
    const { sut, productRepository } = makeSut();
    const product = seedProduct(productRepository, 'Widget');
    const existingComponent = product.components()[0];

    await expect(
      sut.execute(
        new EditProductCommand(product.id, Role.Management, undefined, [
          {
            id: existingComponent.componentId().asString(),
            name: existingComponent.name(),
            materials: [{ id: Identity.new().asString(), name: 'Steel Rod' }],
          },
        ]),
      ),
    ).rejects.toBeInstanceOf(ProductCompositionEntryNotFound);
  });

  it('rejects editing a product with a new (id-less) component that is not already registered', async () => {
    const { sut, productRepository, registeredMaterial } = makeSut();
    const product = seedProduct(productRepository, 'Widget');
    registeredMaterial('Copper Wire');

    await expect(
      sut.execute(
        new EditProductCommand(product.id, Role.Management, undefined, [
          { name: 'Nut', materials: [{ name: 'Copper Wire' }] },
        ]),
      ),
    ).rejects.toBeInstanceOf(ComponentNotRegistered);
  });

  it('rejects adding a new (id-less) material to an existing component that is not already registered', async () => {
    const { sut, productRepository } = makeSut();
    const product = seedProduct(productRepository, 'Widget');
    const existingComponent = product.components()[0];
    const existingMaterial = existingComponent.materials()[0];

    await expect(
      sut.execute(
        new EditProductCommand(product.id, Role.Management, undefined, [
          {
            id: existingComponent.componentId().asString(),
            name: existingComponent.name(),
            materials: [
              {
                id: existingMaterial.materialId().asString(),
                name: existingMaterial.name(),
              },
              { name: 'Copper Wire' },
            ],
          },
        ]),
      ),
    ).rejects.toBeInstanceOf(MaterialNotRegistered);
  });

  describe('the System Admin’s correction (issue #110)', () => {
    const admin = ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true);

    it('renames a product in use, carrying the name into its standard and daily BOMs', async () => {
      const { sut, productRepository, product, propagator } = referenced();

      await sut.execute(
        new EditProductCommand(
          product.id,
          Role.SystemAdmin,
          ProductName.fromString('Gadget'),
          undefined,
          admin,
        ),
      );

      const reloaded = await productRepository.get(product.id);
      expect(reloaded.name().asString()).toBe('Gadget');
      expect(propagator.propagated).toEqual([
        {
          reference: { type: 'Product', id: product.id.asString() },
          correction: { name: 'Gadget' },
        },
      ]);
    });

    it('renames it while its unchanged composition is resent', async () => {
      const { sut, productRepository, product } = referenced();
      const [component] = product.components();
      const [material] = component.materials();
      const composition = product.components();

      await sut.execute(
        new EditProductCommand(
          product.id,
          Role.SystemAdmin,
          ProductName.fromString('Gadget'),
          [
            {
              id: component.componentId().asString(),
              name: component.name(),
              materials: [
                { id: material.materialId().asString(), name: material.name() },
              ],
            },
          ],
          admin,
        ),
      );

      const saved = await productRepository.get(product.id);
      expect(saved.name().asString()).toBe('Gadget');
      expect(saved.components()).toEqual(composition);
    });

    it('still refuses an edit that also changes the composition', async () => {
      const {
        sut,
        productRepository,
        product,
        registeredComponent,
        registeredMaterial,
        propagator,
      } = referenced();
      registeredComponent('Nut');
      registeredMaterial('Copper Wire');

      await expect(
        sut.execute(
          new EditProductCommand(
            product.id,
            Role.SystemAdmin,
            ProductName.fromString('Gadget'),
            [{ name: 'Nut', materials: [{ name: 'Copper Wire' }] }],
            admin,
          ),
        ),
      ).rejects.toBeInstanceOf(RecordHasDependents);
      const reloaded = await productRepository.get(product.id);
      expect(reloaded.name().asString()).toBe('Widget');
      expect(propagator.propagated).toEqual([]);
    });

    it('is the ordinary refusal for anyone else who asks', async () => {
      const { sut, product } = referenced();

      await expect(
        sut.execute(
          new EditProductCommand(
            product.id,
            Role.Management,
            ProductName.fromString('Gadget'),
            undefined,
            ApplyToRelatedRecords.askedBy(Role.Management, true),
          ),
        ),
      ).rejects.toBeInstanceOf(RecordHasDependents);
    });
  });

  // Issue #122: the order of a product's components may change while it is
  // in use — for Management and the System Admin alike — and nothing else.
  describe('reordering the components of a product in use (issue #122)', () => {
    it('lays them out in the new order, and carries it into the snapshots', async () => {
      const {
        sut,
        productRepository,
        orderPropagator,
        product,
        conductor,
        insulation,
        sheath,
      } = cableInUse();

      await sut.execute(
        new EditProductCommand(product.id, Role.Management, undefined, [
          resent(sheath),
          resent(conductor),
          resent(insulation),
        ]),
      );

      expect(namesOf(await productRepository.get(product.id))).toEqual([
        'روکش',
        'هادی',
        'عایق',
      ]);
      expect(orderPropagator.propagated).toEqual([
        {
          reference: { type: 'Product', id: product.id.asString() },
          orderedComponentIds: [
            sheath.componentId().asString(),
            conductor.componentId().asString(),
            insulation.componentId().asString(),
          ],
        },
      ]);
    });

    it('recognises it when the components are sent by name, without ids', async () => {
      const {
        sut,
        productRepository,
        registeredComponent,
        registeredMaterial,
        probe,
        orderPropagator,
      } = makeSut();
      const conductor = registeredComponent('هادی');
      const insulation = registeredComponent('عایق');
      const copper = registeredMaterial('مس');
      const pvc = registeredMaterial('PVC');
      const product = productRepository.seed(
        Product.register(
          ProductName.fromString('کابل'),
          TreeNodeCode.fromString('P-1'),
          TreePath.root(),
          [
            ProductComponentLine.of(conductor.id, 'هادی', [
              ProductMaterialLine.of(copper.id, 'مس'),
            ]),
            ProductComponentLine.of(insulation.id, 'عایق', [
              ProductMaterialLine.of(pvc.id, 'PVC'),
            ]),
          ],
          ProductNaming.path(),
        ),
      );
      probe.given({ type: 'Product', id: product.id.asString() }, [
        { kind: 'standard-bom', name: 'MI-100' },
      ]);

      await sut.execute(
        new EditProductCommand(product.id, Role.Management, undefined, [
          { name: 'عایق', materials: [{ name: 'PVC' }] },
          { name: 'هادی', materials: [{ name: 'مس' }] },
        ]),
      );

      expect(namesOf(await productRepository.get(product.id))).toEqual([
        'عایق',
        'هادی',
      ]);
      expect(orderPropagator.propagated).toHaveLength(1);
    });

    it('allows it with its unchanged name resent', async () => {
      const { sut, productRepository, product, conductor, insulation, sheath } =
        cableInUse();

      await sut.execute(
        new EditProductCommand(
          product.id,
          Role.Management,
          ProductName.fromString('کابل'),
          [resent(insulation), resent(sheath), resent(conductor)],
        ),
      );

      expect(namesOf(await productRepository.get(product.id))).toEqual([
        'عایق',
        'روکش',
        'هادی',
      ]);
    });

    it('refuses a reordering that also adds a component, changing nothing', async () => {
      const {
        sut,
        productRepository,
        registeredComponent,
        registeredMaterial,
        orderPropagator,
        product,
        conductor,
        insulation,
        sheath,
      } = cableInUse();
      registeredComponent('زره');
      registeredMaterial('فولاد');

      await expect(
        sut.execute(
          new EditProductCommand(product.id, Role.Management, undefined, [
            resent(sheath),
            resent(conductor),
            resent(insulation),
            { name: 'زره', materials: [{ name: 'فولاد' }] },
          ]),
        ),
      ).rejects.toBeInstanceOf(RecordHasDependents);
      expect(namesOf(await productRepository.get(product.id))).toEqual([
        'هادی',
        'عایق',
        'روکش',
      ]);
      expect(orderPropagator.propagated).toEqual([]);
    });

    it('refuses a reordering that also renames it, without a correction', async () => {
      const { sut, productRepository, product, conductor, insulation, sheath } =
        cableInUse();

      await expect(
        sut.execute(
          new EditProductCommand(
            product.id,
            Role.Management,
            ProductName.fromString('کابل NYY'),
            [resent(sheath), resent(conductor), resent(insulation)],
          ),
        ),
      ).rejects.toBeInstanceOf(RecordHasDependents);
      expect(namesOf(await productRepository.get(product.id))).toEqual([
        'هادی',
        'عایق',
        'روکش',
      ]);
    });

    it('is still refused before a composition that cannot be resolved is', async () => {
      const { sut, product, conductor, insulation, sheath } = cableInUse();

      await expect(
        sut.execute(
          new EditProductCommand(product.id, Role.Management, undefined, [
            resent(sheath),
            resent(conductor),
            resent(insulation),
            { name: 'ثبت نشده', materials: [{ name: 'ثبت نشده' }] },
          ]),
        ),
      ).rejects.toBeInstanceOf(RecordHasDependents);
    });

    it('rides along with the System Admin’s correction of its name', async () => {
      const {
        sut,
        productRepository,
        propagator,
        orderPropagator,
        product,
        conductor,
        insulation,
        sheath,
      } = cableInUse();

      await sut.execute(
        new EditProductCommand(
          product.id,
          Role.SystemAdmin,
          ProductName.fromString('کابل NYY'),
          [resent(sheath), resent(conductor), resent(insulation)],
          ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true),
        ),
      );

      const saved = await productRepository.get(product.id);
      expect(saved.name().asString()).toBe('کابل NYY');
      expect(namesOf(saved)).toEqual(['روکش', 'هادی', 'عایق']);
      expect(propagator.propagated).toHaveLength(1);
      expect(orderPropagator.propagated).toHaveLength(1);
    });
  });

  // Issue #136: the System Admin may add to, and replace in, the composition
  // of a product in use — confirmed with `applyToRelatedRecords` — and the
  // change is carried into its standard and daily BOMs; a removal stays
  // refused for everyone.
  describe('the System Admin’s correction of its composition (issue #136)', () => {
    const admin = ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true);

    const weights = [
      { standardBomId: 'mi-100', weight: 20 },
      { standardBomId: 'mi-200', weight: 25 },
    ];

    it('adds a material to a component of a product in use, carrying it with its standard weights into the snapshots', async () => {
      const {
        sut,
        productRepository,
        changePropagator,
        product,
        reference,
        core,
        sheath,
        copper,
        pvc,
        coreEntry,
        sheathEntry,
        registeredMaterial,
      } = nyyInUse();
      const tin = registeredMaterial('قلع');

      await sut.execute(
        new EditProductCommand(
          product.id,
          Role.SystemAdmin,
          undefined,
          [coreEntry({ name: 'قلع', standardWeights: weights }), sheathEntry()],
          admin,
        ),
      );

      const saved = await productRepository.get(product.id);
      expect(
        saved
          .components()[0]
          .materials()
          .map((material) => material.name()),
      ).toEqual(['مس', 'قلع']);
      expect(changePropagator.propagated).toEqual([
        {
          reference,
          change: {
            added: [
              {
                componentId: core.id.asString(),
                componentName: 'مغزی',
                materialId: tin.id.asString(),
                materialName: 'قلع',
                componentPosition: 0,
                materialPosition: 1,
                standardWeights: weights,
              },
            ],
            replacedComponents: [],
            replacedMaterials: [],
            finalComposition: [
              {
                componentId: core.id.asString(),
                materialIds: [copper.id.asString(), tin.id.asString()],
              },
              {
                componentId: sheath.id.asString(),
                materialIds: [pvc.id.asString()],
              },
            ],
          },
        },
      ]);
    });

    it('records one ProductCompositionCorrected for the edit', async () => {
      const {
        sut,
        productRepository,
        product,
        coreEntry,
        sheathEntry,
        registeredMaterial,
      } = nyyInUse();
      registeredMaterial('قلع');

      await sut.execute(
        new EditProductCommand(
          product.id,
          Role.SystemAdmin,
          undefined,
          [coreEntry({ name: 'قلع', standardWeights: weights }), sheathEntry()],
          admin,
        ),
      );

      expect(productRepository.savedEvents).toEqual([
        new ProductCompositionCorrected(
          product.id.asString(),
          [
            { name: 'مغزی', materials: [{ name: 'مس' }] },
            { name: 'روکش', materials: [{ name: 'PVC' }] },
          ],
          [
            { name: 'مغزی', materials: [{ name: 'مس' }, { name: 'قلع' }] },
            { name: 'روکش', materials: [{ name: 'PVC' }] },
          ],
          'کابل NYY',
          'کابل NYY',
          'path',
          'path',
        ),
      ]);
    });

    // Issue #141: the naming and the folder are part of the same edit, so the
    // full name is judged once, as the edit leaves it, and the edit stays
    // one event.
    it('changes its naming in the same correction, still one event', async () => {
      const world = nyyInUse();
      const network = world.folders.seedUnder(null, 'شبکه', '02');
      const utp = world.folders.seedUnder(network, 'UTP', '003');
      const manual = world.productRepository.seed(
        Product.register(
          ProductName.fromString('کابل NYY دستی'),
          TreeNodeCode.fromString('P-2'),
          world.folders.locationIn(utp),
          [
            ProductComponentLine.of(world.core.id, 'مغزی', [
              ProductMaterialLine.of(world.copper.id, 'مس'),
            ]),
            ProductComponentLine.of(world.sheath.id, 'روکش', [
              ProductMaterialLine.of(world.pvc.id, 'PVC'),
            ]),
          ],
          ProductNaming.manual(),
        ),
      );
      world.probe.given({ type: 'Product', id: manual.id.asString() }, [
        { kind: 'standard-bom', name: 'MI-300' },
      ]);
      world.registeredMaterial('قلع');

      await world.sut.execute(
        new EditProductCommand(
          manual.id,
          Role.SystemAdmin,
          ProductName.fromString(''),
          [
            world.coreEntry({ name: 'قلع', standardWeights: weights }),
            world.sheathEntry(),
          ],
          admin,
          TreeNodeCode.fromString('P-2'),
          undefined,
          ProductNaming.path(),
        ),
      );

      expect(manual.fullName()).toBe('شبکه UTP');
      expect(world.productRepository.savedEvents).toEqual([
        new ProductCompositionCorrected(
          manual.id.asString(),
          [
            { name: 'مغزی', materials: [{ name: 'مس' }] },
            { name: 'روکش', materials: [{ name: 'PVC' }] },
          ],
          [
            { name: 'مغزی', materials: [{ name: 'مس' }, { name: 'قلع' }] },
            { name: 'روکش', materials: [{ name: 'PVC' }] },
          ],
          'کابل NYY دستی',
          '',
          'manual',
          'path',
        ),
      ]);
    });

    it('judges the full name where a move in the same correction leaves it', async () => {
      const {
        sut,
        productRepository,
        folders,
        product,
        coreEntry,
        sheathEntry,
        registeredMaterial,
      } = nyyInUse();
      const network = folders.seedUnder(null, 'شبکه', '02');
      const utp = folders.seedUnder(network, 'UTP', '003');
      registeredMaterial('قلع');

      await sut.execute(
        new EditProductCommand(
          product.id,
          Role.SystemAdmin,
          ProductName.fromString(''),
          [coreEntry({ name: 'قلع', standardWeights: weights }), sheathEntry()],
          admin,
          TreeNodeCode.fromString('P-1'),
          utp.id,
        ),
      );

      expect(product.fullName()).toBe('شبکه UTP');
      expect(product.fullCode()).toBe('02/003/P-1');
      expect(productRepository.savedEvents).toEqual([
        new ProductCompositionCorrected(
          product.id.asString(),
          [
            { name: 'مغزی', materials: [{ name: 'مس' }] },
            { name: 'روکش', materials: [{ name: 'PVC' }] },
          ],
          [
            { name: 'مغزی', materials: [{ name: 'مس' }, { name: 'قلع' }] },
            { name: 'روکش', materials: [{ name: 'PVC' }] },
          ],
          'کابل NYY',
          '',
          'path',
          'path',
        ),
        new ProductMoved(
          product.id.asString(),
          null,
          utp.id.asString(),
          'کابل NYY',
          'شبکه UTP',
          'P-1',
          '02/003/P-1',
        ),
      ]);
    });

    it('adds a component, each of its materials with its standard weights', async () => {
      const {
        sut,
        changePropagator,
        product,
        coreEntry,
        sheathEntry,
        registeredComponent,
        registeredMaterial,
      } = nyyInUse();
      const armour = registeredComponent('زره');
      const steel = registeredMaterial('فولاد');

      await sut.execute(
        new EditProductCommand(
          product.id,
          Role.SystemAdmin,
          undefined,
          [
            coreEntry(),
            sheathEntry(),
            {
              name: 'زره',
              materials: [{ name: 'فولاد', standardWeights: weights }],
            },
          ],
          admin,
        ),
      );

      expect(changePropagator.propagated[0].change.added).toEqual([
        {
          componentId: armour.id.asString(),
          componentName: 'زره',
          materialId: steel.id.asString(),
          materialName: 'فولاد',
          componentPosition: 2,
          materialPosition: 0,
          standardWeights: weights,
        },
      ]);
    });

    it('replaces a material and a component, their ids and names carried into the snapshots', async () => {
      const {
        sut,
        productRepository,
        changePropagator,
        product,
        core,
        sheath,
        copper,
        pvc,
        registeredComponent,
        registeredMaterial,
      } = nyyInUse();
      const conductor = registeredComponent('هادی');
      const pe = registeredMaterial('PE');

      await sut.execute(
        new EditProductCommand(
          product.id,
          Role.SystemAdmin,
          undefined,
          [
            {
              replacesId: core.id.asString(),
              name: 'هادی',
              materials: [{ id: copper.id.asString(), name: 'مس' }],
            },
            {
              id: sheath.id.asString(),
              name: 'روکش',
              materials: [{ replacesId: pvc.id.asString(), name: 'PE' }],
            },
          ],
          admin,
        ),
      );

      expect(namesOf(await productRepository.get(product.id))).toEqual([
        'هادی',
        'روکش',
      ]);
      const { change } = changePropagator.propagated[0];
      expect(change.replacedComponents).toEqual([
        {
          previousComponentId: core.id.asString(),
          componentId: conductor.id.asString(),
          name: 'هادی',
        },
      ]);
      expect(change.replacedMaterials).toEqual([
        {
          componentId: sheath.id.asString(),
          previousMaterialId: pvc.id.asString(),
          materialId: pe.id.asString(),
          name: 'PE',
        },
      ]);
      expect(change.added).toEqual([]);
    });

    it('corrects the name in the same edit, carried along, still one event', async () => {
      const {
        sut,
        productRepository,
        propagator,
        changePropagator,
        product,
        reference,
        coreEntry,
        sheathEntry,
        registeredMaterial,
      } = nyyInUse();
      registeredMaterial('قلع');

      await sut.execute(
        new EditProductCommand(
          product.id,
          Role.SystemAdmin,
          ProductName.fromString('کابل NYY-2'),
          [sheathEntry(), coreEntry({ name: 'قلع', standardWeights: weights })],
          admin,
        ),
      );

      const saved = await productRepository.get(product.id);
      expect(saved.name().asString()).toBe('کابل NYY-2');
      expect(namesOf(saved)).toEqual(['روکش', 'مغزی']);
      expect(productRepository.savedEvents).toHaveLength(1);
      expect(productRepository.savedEvents[0]).toBeInstanceOf(
        ProductCompositionCorrected,
      );
      expect(propagator.propagated).toEqual([
        { reference, correction: { name: 'کابل NYY-2' } },
      ]);
      expect(changePropagator.propagated).toHaveLength(1);
    });

    it.each([
      [
        'a component',
        (world: ReturnType<typeof nyyInUse>) => [
          world.coreEntry({ name: 'قلع', standardWeights: weights }),
        ],
      ],
      [
        'a material of a component it keeps',
        (world: ReturnType<typeof nyyInUse>) => [
          {
            id: world.core.id.asString(),
            name: 'مغزی',
            materials: [{ name: 'قلع', standardWeights: weights }],
          },
          world.sheathEntry(),
        ],
      ],
    ])(
      'refuses removing %s, even with additions, writing and carrying nothing',
      async (_label, composition) => {
        const world = nyyInUse();
        world.registeredMaterial('قلع');
        const before = world.product.components();

        await expect(
          world.sut.execute(
            new EditProductCommand(
              world.product.id,
              Role.SystemAdmin,
              undefined,
              composition(world),
              admin,
            ),
          ),
        ).rejects.toBeInstanceOf(RecordHasDependents);
        const saved = await world.productRepository.get(world.product.id);
        expect(saved.components()).toEqual(before);
        expect(world.changePropagator.propagated).toEqual([]);
      },
    );

    it('is the ordinary refusal for Management asking for it', async () => {
      const {
        sut,
        changePropagator,
        product,
        coreEntry,
        sheathEntry,
        registeredMaterial,
      } = nyyInUse();
      registeredMaterial('قلع');

      await expect(
        sut.execute(
          new EditProductCommand(
            product.id,
            Role.Management,
            undefined,
            [
              coreEntry({ name: 'قلع', standardWeights: weights }),
              sheathEntry(),
            ],
            ApplyToRelatedRecords.askedBy(Role.Management, true),
          ),
        ),
      ).rejects.toBeInstanceOf(RecordHasDependents);
      expect(changePropagator.propagated).toEqual([]);
    });

    it('refuses an unknown replacesId as an entry not found', async () => {
      const { sut, product, sheathEntry, registeredComponent } = nyyInUse();
      registeredComponent('هادی');

      await expect(
        sut.execute(
          new EditProductCommand(
            product.id,
            Role.SystemAdmin,
            undefined,
            [
              {
                replacesId: Identity.new().asString(),
                name: 'هادی',
                materials: [{ name: 'مس' }],
              },
              sheathEntry(),
            ],
            admin,
          ),
        ),
      ).rejects.toBeInstanceOf(ProductCompositionEntryNotFound);
    });

    it('refuses adding a material that is not registered as such, not as a 409', async () => {
      const { sut, product, coreEntry, sheathEntry } = nyyInUse();

      await expect(
        sut.execute(
          new EditProductCommand(
            product.id,
            Role.SystemAdmin,
            undefined,
            [
              coreEntry({ name: 'ثبت نشده', standardWeights: weights }),
              sheathEntry(),
            ],
            admin,
          ),
        ),
      ).rejects.toBeInstanceOf(MaterialNotRegistered);
    });

    it('refuses a material added twice to one component, carrying nothing', async () => {
      const { sut, changePropagator, product, coreEntry, sheathEntry } =
        nyyInUse();

      await expect(
        sut.execute(
          new EditProductCommand(
            product.id,
            Role.SystemAdmin,
            undefined,
            [
              coreEntry({ name: 'مس', standardWeights: weights }),
              sheathEntry(),
            ],
            admin,
          ),
        ),
      ).rejects.toBeInstanceOf(ProductCompositionDuplicateEntry);
      expect(changePropagator.propagated).toEqual([]);
    });

    it('edits a product not in use the ordinary way without the flag, carrying nothing', async () => {
      const world = nyyInUse();
      world.probe.given(world.reference, []);
      world.registeredMaterial('قلع');

      await world.sut.execute(
        new EditProductCommand(world.product.id, Role.Management, undefined, [
          world.coreEntry({ name: 'قلع' }),
          world.sheathEntry(),
        ]),
      );

      const saved = await world.productRepository.get(world.product.id);
      expect(saved.components()[0].materials()).toHaveLength(2);
      expect(world.productRepository.savedEvents).not.toContainEqual(
        expect.any(ProductCompositionCorrected),
      );
      expect(world.changePropagator.propagated).toEqual([]);
    });
  });
  // The product tree: a product's own code and its folder are edited with
  // its name — a change of folder is a move — and a product in use keeps all
  // three but for the System Admin's confirmed correction.
  describe('in the product tree', () => {
    it('edits its own code, recomputing its full code', async () => {
      const { sut, product, productRepository } = placed();

      await sut.execute(treeEdit(product, { code: '8' }));

      expect(product.fullCode()).toBe('02/003/8');
      expect(productRepository.savedEvents).toEqual([
        new ProductRenamed(
          product.id.asString(),
          'LEGRAND',
          'LEGRAND',
          '7',
          '8',
          'path',
          'path',
        ),
      ]);
    });

    it('edits its own name, recomputing its full name', async () => {
      const { sut, product } = placed();

      await sut.execute(treeEdit(product, { name: 'NEXANS' }));

      expect(product.fullName()).toBe('شبکه UTP NEXANS');
    });

    it('records a rename before a new composition given in the same edit', async () => {
      const {
        sut,
        product,
        productRepository,
        registeredComponent,
        registeredMaterial,
      } = placed();
      registeredComponent('عایق');
      registeredMaterial('PVC');

      await sut.execute(
        new EditProductCommand(
          product.id,
          Role.Management,
          ProductName.fromString('NEXANS'),
          [{ name: 'عایق', materials: [{ name: 'PVC' }] }],
        ),
      );

      expect(
        productRepository.savedEvents.map((event) => event.constructor.name),
      ).toEqual(['ProductRenamed', 'ProductComponentsUpdated']);
    });

    it('moves it to another folder', async () => {
      const { sut, product, productRepository, utp, power } = placed();

      await sut.execute(
        treeEdit(product, { folderId: power.id, editorRole: Role.SystemAdmin }),
      );

      expect(product.folderId()).toEqual(power.id);
      expect(product.fullName()).toBe('قدرت LEGRAND');
      expect(productRepository.savedEvents).toEqual([
        new ProductMoved(
          product.id.asString(),
          utp.id.asString(),
          power.id.asString(),
          'شبکه UTP LEGRAND',
          'قدرت LEGRAND',
          '02/003/7',
          '01/7',
        ),
      ]);
    });

    it('moves it to the root for no folder, and keeps its folder when none is given', async () => {
      const { sut, product, utp } = placed();

      await sut.execute(treeEdit(product, { name: 'LEGRAND' }));
      expect(product.folderId()).toEqual(utp.id);

      await sut.execute(
        treeEdit(product, { folderId: null, editorRole: Role.SystemAdmin }),
      );
      expect(product.folderId()).toBeNull();
      expect(product.fullCode()).toBe('7');
    });

    it('locks the children of the folder it leaves and of the one it goes to', async () => {
      const { sut, lock, product, utp, power } = placed();

      await sut.execute(
        treeEdit(product, { folderId: power.id, editorRole: Role.SystemAdmin }),
      );

      expect(lock.taken).toEqual([
        'structure:shared',
        `parent:${utp.id.asString()}`,
        `parent:${power.id.asString()}`,
      ]);
    });

    // A standard BOM registered while the edit decides would keep the old
    // full name or code: the product is locked against a snapshot first.
    it('locks the product against snapshots before it asks what references it', async () => {
      const { sut, lockObserver, product } = placed();

      await sut.execute(treeEdit(product, { code: '8' }));

      expect(lockObserver.lockedWhenFirstAsked).toEqual([product.id]);
    });

    it('takes the tree-wide structure lock before reading anything', async () => {
      const { sut, lock } = placed();
      lock.refuseStructure();

      await expect(
        sut.execute(new EditProductCommand(Identity.new(), Role.Management)),
      ).rejects.toThrow(RecordingProductTreeLock.REFUSED);
    });

    // Review Focus 2.
    it('refuses a move to where a folder has its name, changing nothing', async () => {
      const { sut, folders, product, power, productRepository } = placed();
      folders.seedUnder(power, 'LEGRAND', '9');

      await expect(
        sut.execute(
          treeEdit(product, {
            folderId: power.id,
            editorRole: Role.SystemAdmin,
          }),
        ),
      ).rejects.toThrow(ProductTreeNameTaken.of('LEGRAND'));
      expect(product.fullName()).toBe('شبکه UTP LEGRAND');
      expect(productRepository.savedEvents).toEqual([]);
    });

    it('refuses a code a folder beside it has', async () => {
      const { sut, folders, product, utp } = placed();
      folders.seedUnder(utp, 'مس', '4');

      await expect(
        sut.execute(treeEdit(product, { code: '4' })),
      ).rejects.toThrow(ProductTreeCodeTaken.of('4'));
    });

    it('accepts keeping its own name and code beside its siblings', async () => {
      const { sut, folders, product, productRepository, utp } = placed();
      productRepository.seed(productAt(folders.locationIn(utp), 'NEXANS', '8'));

      await expect(
        sut.execute(treeEdit(product, { name: 'LEGRAND', code: '7' })),
      ).resolves.toBeUndefined();
    });

    it('refuses the full name of a product along another path', async () => {
      const { sut, folders, productRepository, product } = placed();
      const other = folders.seedUnder(null, 'شبکه UTP', '05');
      productRepository.seed(
        productAt(folders.locationIn(other), 'NEXANS', '1'),
      );

      await expect(
        sut.execute(treeEdit(product, { name: 'NEXANS' })),
      ).rejects.toThrow(ProductFullNameTaken.of('شبکه UTP NEXANS'));
      expect(product.name().asString()).toBe('LEGRAND');
    });

    it('refuses an unknown folder, and a product as the folder', async () => {
      const { sut, productRepository, product } = placed();
      const unknown = Identity.new();
      const other = productRepository.seed(
        productAt(TreePath.root(), 'کابل NYY', 'TMP-1'),
      );

      await expect(
        sut.execute(
          treeEdit(product, {
            folderId: unknown,
            editorRole: Role.SystemAdmin,
          }),
        ),
      ).rejects.toThrow(ProductFolderNotFound.withId(unknown.asString()));
      await expect(
        sut.execute(
          treeEdit(product, {
            folderId: other.id,
            editorRole: Role.SystemAdmin,
          }),
        ),
      ).rejects.toThrow(ProductCannotHaveChildren.of(other.id.asString()));
    });

    // Issue #137: where a product sits in the tree is the System Admin's to
    // change; Management and the factory manager edit it where it is.
    describe('moving it, for the System Admin alone', () => {
      it.each([Role.Management, Role.FactoryManager, null])(
        'refuses %s a move to another folder, changing nothing',
        async (editorRole) => {
          const { sut, product, power, productRepository } = placed();

          await expect(
            sut.execute(treeEdit(product, { folderId: power.id, editorRole })),
          ).rejects.toThrow(ProductMoveNotPermitted.of(product.id.asString()));
          expect(product.fullName()).toBe('شبکه UTP LEGRAND');
          expect(productRepository.savedEvents).toEqual([]);
        },
      );

      it('refuses Management a move to the root', async () => {
        const { sut, product } = placed();

        await expect(
          sut.execute(
            treeEdit(product, { folderId: null, editorRole: Role.Management }),
          ),
        ).rejects.toBeInstanceOf(ProductMoveNotPermitted);
        expect(product.fullCode()).toBe('02/003/7');
      });

      it('refuses it before the destination is checked for its name', async () => {
        const { sut, folders, product, power } = placed();
        folders.seedUnder(power, 'LEGRAND', '9');

        await expect(
          sut.execute(
            treeEdit(product, {
              folderId: power.id,
              editorRole: Role.FactoryManager,
            }),
          ),
        ).rejects.toBeInstanceOf(ProductMoveNotPermitted);
      });

      it('lets Management edit its code with its current folder resent, which is no move', async () => {
        const { sut, product, utp } = placed();

        await sut.execute(
          treeEdit(product, {
            code: '8',
            folderId: utp.id,
            editorRole: Role.Management,
          }),
        );

        expect(product.folderId()).toEqual(utp.id);
        expect(product.fullCode()).toBe('02/003/8');
      });

      it('lets the factory manager edit a product at the root with the root resent', async () => {
        const { sut, productRepository } = makeSut();
        const product = productRepository.seed(
          productAt(TreePath.root(), 'LEGRAND', '7'),
        );

        await sut.execute(
          treeEdit(product, {
            code: '8',
            folderId: null,
            editorRole: Role.FactoryManager,
          }),
        );

        expect(product.folderId()).toBeNull();
        expect(product.fullCode()).toBe('8');
      });

      it('lets Management edit it with no folder given, which is no move', async () => {
        const { sut, product, utp } = placed();

        await sut.execute(
          treeEdit(product, { name: 'NEXANS', editorRole: Role.Management }),
        );

        expect(product.folderId()).toEqual(utp.id);
        expect(product.fullName()).toBe('شبکه UTP NEXANS');
      });
    });

    describe('while it is in use', () => {
      it("refuses Management's change of its code, changing nothing", async () => {
        const { sut, product, inUse, propagator } = placed();
        inUse();

        await expect(
          sut.execute(
            treeEdit(product, { code: '8', editorRole: Role.Management }),
          ),
        ).rejects.toBeInstanceOf(RecordHasDependents);
        expect(product.fullCode()).toBe('02/003/7');
        expect(propagator.propagated).toEqual([]);
      });

      // Issue #137: not the System Admin, not allowed to move it at all —
      // the refusal comes before the one of a product in use.
      it("refuses Management's move as not permitted before it is refused as in use", async () => {
        const { sut, product, power, inUse, propagator } = placed();
        inUse();

        await expect(
          sut.execute(
            treeEdit(product, {
              folderId: power.id,
              applyToRelatedRecords: ApplyToRelatedRecords.askedBy(
                Role.Management,
                true,
              ),
              editorRole: Role.Management,
            }),
          ),
        ).rejects.toBeInstanceOf(ProductMoveNotPermitted);
        expect(product.fullCode()).toBe('02/003/7');
        expect(propagator.propagated).toEqual([]);
      });

      it("carries the System Admin's corrected code into its snapshots as its new full code", async () => {
        const { sut, product, inUse, propagator } = placed();
        inUse();

        await sut.execute(
          treeEdit(product, {
            code: '8',
            applyToRelatedRecords: systemAdminsTreeCorrection(),
          }),
        );

        expect(propagator.propagated).toEqual([
          {
            reference: { type: 'Product', id: product.id.asString() },
            correction: { code: '02/003/8' },
          },
        ]);
      });

      it("carries the System Admin's confirmed move into its snapshots as its new full name and code", async () => {
        const { sut, product, power, inUse, propagator } = placed();
        inUse();

        await sut.execute(
          treeEdit(product, {
            folderId: power.id,
            applyToRelatedRecords: systemAdminsTreeCorrection(),
            editorRole: Role.SystemAdmin,
          }),
        );

        expect(product.folderId()).toEqual(power.id);
        expect(propagator.propagated).toEqual([
          {
            reference: { type: 'Product', id: product.id.asString() },
            correction: { name: 'قدرت LEGRAND', code: '01/7' },
          },
        ]);
        expect(propagator.previousFields).toEqual([
          { name: 'شبکه UTP LEGRAND', code: '02/003/7' },
        ]);
      });

      it("still holds the System Admin's move to the destination's namespace", async () => {
        const { sut, folders, product, power, inUse, propagator } = placed();
        inUse();
        folders.seedUnder(power, 'LEGRAND', '9');

        await expect(
          sut.execute(
            treeEdit(product, {
              folderId: power.id,
              applyToRelatedRecords: systemAdminsTreeCorrection(),
              editorRole: Role.SystemAdmin,
            }),
          ),
        ).rejects.toBeInstanceOf(ProductTreeNameTaken);
        expect(propagator.propagated).toEqual([]);
      });
    });

    // Issue #141: how its full name is made — a change of it is an edit of
    // its name.
    describe('its naming', () => {
      it('names it by hand, its name its whole full name', async () => {
        const { sut, product, productRepository } = placed();

        await sut.execute(treeEdit(product, { naming: 'manual' }));

        expect(product.fullName()).toBe('LEGRAND');
        expect(product.fullCode()).toBe('02/003/7');
        expect(product.naming()).toEqual(ProductNaming.manual());
        expect(productRepository.savedEvents).toEqual([
          new ProductRenamed(
            product.id.asString(),
            'LEGRAND',
            'LEGRAND',
            '7',
            '7',
            'path',
            'manual',
          ),
        ]);
      });

      it('names a product named by hand by its path again', async () => {
        const { sut, manual } = placedManually();

        await sut.execute(treeEdit(manual, { naming: 'path' }));

        expect(manual.fullName()).toBe('شبکه UTP کابل لگراند');
      });

      it('keeps its naming when none is given', async () => {
        const { sut, manual } = placedManually();

        await sut.execute(treeEdit(manual, { code: '9' }));

        expect(manual.fullName()).toBe('کابل لگراند');
        expect(manual.fullCode()).toBe('02/003/9');
        expect(manual.naming()).toEqual(ProductNaming.manual());
      });

      it('takes away its closing phrase, leaving it named by its folders alone', async () => {
        const { sut, product } = placed();

        await sut.execute(treeEdit(product, { name: '' }));

        expect(product.name().asString()).toBe('');
        expect(product.fullName()).toBe('شبکه UTP');
      });

      it('refuses leaving it no full name, changing nothing', async () => {
        const { sut, product, productRepository } = placed();

        await expect(
          sut.execute(treeEdit(product, { name: '', naming: 'manual' })),
        ).rejects.toThrow(ProductFullNameEmpty);
        expect(product.fullName()).toBe('شبکه UTP LEGRAND');
        expect(productRepository.savedEvents).toEqual([]);
      });

      it('refuses, as its full name, a manual name another product already has as its full name', async () => {
        const { sut, product, productRepository, folders, power } = placed();
        productRepository.seed(
          productAt(folders.locationIn(power), 'NEXANS', '1'),
        );

        await expect(
          sut.execute(
            treeEdit(product, { name: 'قدرت NEXANS', naming: 'manual' }),
          ),
        ).rejects.toThrow(ProductFullNameTaken.of('قدرت NEXANS'));
      });

      it("refuses Management's change of the naming of a product in use, changing nothing", async () => {
        const { sut, product, inUse, propagator } = placed();
        inUse();

        await expect(
          sut.execute(treeEdit(product, { naming: 'manual' })),
        ).rejects.toBeInstanceOf(RecordHasDependents);
        expect(product.naming()).toEqual(ProductNaming.path());
        expect(product.fullName()).toBe('شبکه UTP LEGRAND');
        expect(propagator.propagated).toEqual([]);
      });

      it("carries the System Admin's change of the naming alone into its snapshots as its new full name", async () => {
        const { sut, product, inUse, propagator } = placed();
        inUse();

        await sut.execute(
          treeEdit(product, {
            naming: 'manual',
            applyToRelatedRecords: systemAdminsTreeCorrection(),
          }),
        );

        expect(product.fullName()).toBe('LEGRAND');
        expect(propagator.propagated).toEqual([
          {
            reference: { type: 'Product', id: product.id.asString() },
            correction: { name: 'LEGRAND' },
          },
        ]);
        expect(propagator.previousFields).toEqual([
          { name: 'شبکه UTP LEGRAND', code: '02/003/7' },
        ]);
      });

      it('carries only the new full code of a product named by hand the System Admin moves; its full name stays', async () => {
        const { sut, manual, power, manualInUse, propagator } =
          placedManually();
        manualInUse();

        await sut.execute(
          treeEdit(manual, {
            folderId: power.id,
            applyToRelatedRecords: systemAdminsTreeCorrection(),
            editorRole: Role.SystemAdmin,
          }),
        );

        expect(manual.fullName()).toBe('کابل لگراند');
        expect(propagator.propagated).toEqual([
          {
            reference: { type: 'Product', id: manual.id.asString() },
            correction: { code: '01/8' },
          },
        ]);
      });
    });
  });
});
