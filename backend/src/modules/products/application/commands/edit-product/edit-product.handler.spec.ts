import {
  ApplyToRelatedRecords,
  RecordDependencies,
  RecordHasDependents,
} from '@framework/application';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { StubCorrectionPropagator } from '@framework/application/support/stub-correction-propagator';
import { StubDependentsProbe } from '@framework/application/support/stub-dependents-probe';
import { EntityNotFound, Identity, Role } from '@framework/domain';
import {
  ProductFolderNotFound,
  ProductMoveNotPermitted,
} from '@products/application/exceptions';
import { ProductTree } from '@products/application/service/product-tree';
import { InMemoryProductFolderRepository } from '@products/application/support/in-memory-product-folder-repository';
import { InMemoryProductRepository } from '@products/application/support/in-memory-product-repository';
import { LockObservingProbe } from '@products/application/support/lock-observing-probe';
import { productAt } from '@products/application/support/product-tree-fixtures';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { ProductMoved } from '@products/domain/events/product-moved.event';
import { ProductRenamed } from '@products/domain/events/product-renamed.event';
import { ProductCannotHaveChildren } from '@products/domain/exceptions/product-cannot-have-children.exception';
import { ProductFullNameEmpty } from '@products/domain/exceptions/product-full-name-empty.exception';
import { ProductFullNameTaken } from '@products/domain/exceptions/product-full-name-taken.exception';
import { ProductTreeCodeTaken } from '@products/domain/exceptions/product-tree-code-taken.exception';
import { ProductTreeNameTaken } from '@products/domain/exceptions/product-tree-name-taken.exception';
import { ProductTreeParentFull } from '@products/domain/exceptions/product-tree-parent-full.exception';
import { Product } from '@products/domain/product.aggregate';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreePath } from '@products/domain/value/tree-path.vo';

import { EditProductCommand } from './edit-product.command';
import { EditProductHandler } from './edit-product.handler';

function makeSut() {
  const productRepository = new InMemoryProductRepository();
  const folders = new InMemoryProductFolderRepository();
  const lock = new RecordingProductTreeLock();
  const probe = new StubDependentsProbe();
  const lockObserver = new LockObservingProbe(productRepository);
  const propagator = new StubCorrectionPropagator();
  const sut = new EditProductHandler(
    productRepository,
    new ProductTree(folders, productRepository),
    lock,
    new RecordDependencies([probe, lockObserver], [propagator]),
    new ImmediateUnitOfWork(),
  );
  return {
    sut,
    productRepository,
    folders,
    lock,
    lockObserver,
    probe,
    propagator,
  };
}

function seedProduct(
  productRepository: InMemoryProductRepository,
  name: string,
): Product {
  return productRepository.seed(
    Product.register(
      ProductName.fromString(name),
      TreeNodeCode.fromStored(`P-${name}`),
      TreePath.root(),
      ProductNaming.path(),
    ),
  );
}

/** «Widget», referenced by an MI (ADR 0011). */
function referenced() {
  const world = makeSut();
  const product = seedProduct(world.productRepository, 'Widget');
  world.probe.given({ type: 'Product', id: product.id.asString() }, [
    { kind: 'manufacturing-instruction', name: 'MI-100' },
  ]);
  return { ...world, product };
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
      { kind: 'manufacturing-instruction', name: 'MI-100' },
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
      { kind: 'manufacturing-instruction', name: 'MI-200' },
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
  it('refuses renaming a product an MI references, leaving it unchanged', async () => {
    const { sut, productRepository, probe } = makeSut();
    const product = seedProduct(productRepository, 'Widget');
    probe.given({ type: 'Product', id: product.id.asString() }, [
      { kind: 'manufacturing-instruction', name: 'MI-100' },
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

  it('renames a product', async () => {
    const { sut, productRepository } = makeSut();
    const product = seedProduct(productRepository, 'Widget');

    await sut.execute(
      new EditProductCommand(
        product.id,
        Role.Management,
        ProductName.fromString('Gadget'),
      ),
    );

    const saved = await productRepository.get(product.id);
    expect(saved.name().asString()).toBe('Gadget');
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

  describe('the System Admin’s correction (issue #110)', () => {
    const admin = ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true);

    it('renames a product in use, carrying the name into its snapshots', async () => {
      const { sut, productRepository, product, propagator } = referenced();

      await sut.execute(
        new EditProductCommand(
          product.id,
          Role.SystemAdmin,
          ProductName.fromString('Gadget'),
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

    it('is the ordinary refusal for anyone else who asks', async () => {
      const { sut, product } = referenced();

      await expect(
        sut.execute(
          new EditProductCommand(
            product.id,
            Role.Management,
            ProductName.fromString('Gadget'),
            ApplyToRelatedRecords.askedBy(Role.Management, true),
          ),
        ),
      ).rejects.toBeInstanceOf(RecordHasDependents);
    });
  });

  // The product tree: a product's own code and its folder are edited with
  // its name — a change of folder is a move — and a product in use keeps all
  // three but for the System Admin's confirmed correction.
  describe('in the product tree', () => {
    it('edits its own code, recomputing its full code', async () => {
      const { sut, product, productRepository } = placed();

      await sut.execute(treeEdit(product, { code: '08' }));

      expect(product.fullCode()).toBe('02/003/08');
      expect(productRepository.savedEvents).toEqual([
        new ProductRenamed(
          product.id.asString(),
          'LEGRAND',
          'LEGRAND',
          '7',
          '08',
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
          '01/01',
          '7',
          '01',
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
      // Beside «قدرت» (01) and «شبکه» (02) there.
      expect(product.fullCode()).toBe('03');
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

      await sut.execute(treeEdit(product, { code: '08' }));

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
      folders.seedUnder(utp, 'مس', '04');

      await expect(
        sut.execute(treeEdit(product, { code: '04' })),
      ).rejects.toThrow(ProductTreeCodeTaken.of('04'));
    });

    it('accepts keeping its own name and code beside its siblings', async () => {
      const { sut, folders, productRepository, utp } = placed();
      const product = productRepository.seed(
        productAt(folders.locationIn(utp), 'NYY', '07'),
      );
      productRepository.seed(productAt(folders.locationIn(utp), 'NEXANS', '8'));

      await expect(
        sut.execute(treeEdit(product, { name: 'NYY', code: '07' })),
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

    // Issue #148: the system gives codes; an edit may set another.
    describe('its code', () => {
      it('is kept, a tmp one too, when none is given', async () => {
        const { sut, folders, productRepository, utp } = placed();
        const old = productRepository.seed(
          productAt(folders.locationIn(utp), 'قدیمی', 'tmp-3'),
        );

        await sut.execute(treeEdit(old, { name: 'NEXANS' }));

        expect(old.code()?.asString()).toBe('tmp-3');
        expect(old.fullCode()).toBe('02/003/tmp-3');
      });

      it('is the smallest free one of the folder it moves to, the one sent ignored', async () => {
        const { sut, folders, productRepository, product, power } = placed();
        folders.seedUnder(power, 'NYY', '01');
        productRepository.seed(
          productAt(folders.locationIn(power), 'NYM', '03'),
        );

        await sut.execute(
          treeEdit(product, {
            code: '09',
            folderId: power.id,
            editorRole: Role.SystemAdmin,
          }),
        );

        expect(product.fullCode()).toBe('01/02');
      });

      it('is kept when its own folder is resent', async () => {
        const { sut, productRepository, product, utp } = placed();

        await sut.execute(
          treeEdit(product, {
            folderId: utp.id,
            editorRole: Role.SystemAdmin,
          }),
        );

        expect(product.code()?.asString()).toBe('7');
        expect(productRepository.savedEvents).toEqual([]);
      });

      it('is given to a product that has none yet, when it is edited', async () => {
        const { sut, productRepository } = placed();
        const old = productRepository.seed(
          Product.fromPersistence(
            Identity.new(),
            ProductName.fromString('کابل NYY'),
            null,
            { folderId: null, fullName: 'کابل NYY', fullCode: null },
            ProductNaming.path(),
          ),
        );

        await sut.execute(treeEdit(old, { name: 'کابل NYM' }));

        // «قدرت» is 01 and «شبکه» 02 at the root.
        expect(old.fullCode()).toBe('03');
      });

      it('refuses a move into a folder whose 99 codes are taken, changing nothing', async () => {
        const { sut, folders, productRepository, product, power } = placed();
        for (let number = 1; number <= 99; number++) {
          folders.seedUnder(
            power,
            `گره ${number}`,
            String(number).padStart(2, '0'),
          );
        }

        await expect(
          sut.execute(
            treeEdit(product, {
              folderId: power.id,
              editorRole: Role.SystemAdmin,
            }),
          ),
        ).rejects.toThrow(ProductTreeParentFull.of(power.id.asString()));
        expect(product.fullCode()).toBe('02/003/7');
        expect(productRepository.savedEvents).toEqual([]);
      });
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
            code: '08',
            folderId: utp.id,
            editorRole: Role.Management,
          }),
        );

        expect(product.folderId()).toEqual(utp.id);
        expect(product.fullCode()).toBe('02/003/08');
      });

      it('lets the factory manager edit a product at the root with the root resent', async () => {
        const { sut, productRepository } = makeSut();
        const product = productRepository.seed(
          productAt(TreePath.root(), 'LEGRAND', '7'),
        );

        await sut.execute(
          treeEdit(product, {
            code: '08',
            folderId: null,
            editorRole: Role.FactoryManager,
          }),
        );

        expect(product.folderId()).toBeNull();
        expect(product.fullCode()).toBe('08');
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
            treeEdit(product, { code: '08', editorRole: Role.Management }),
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
            code: '08',
            applyToRelatedRecords: systemAdminsTreeCorrection(),
          }),
        );

        expect(propagator.propagated).toEqual([
          {
            reference: { type: 'Product', id: product.id.asString() },
            correction: { code: '02/003/08' },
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
            correction: { name: 'قدرت LEGRAND', code: '01/01' },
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

        await sut.execute(treeEdit(manual, { code: '09' }));

        expect(manual.fullName()).toBe('کابل لگراند');
        expect(manual.fullCode()).toBe('02/003/09');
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
            correction: { code: '01/01' },
          },
        ]);
      });
    });
  });
});
