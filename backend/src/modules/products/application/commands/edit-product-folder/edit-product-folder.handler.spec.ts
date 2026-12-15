import {
  ApplyToRelatedRecords,
  RecordHasDependents,
} from '@framework/application';
import { Identity, Role } from '@framework/domain';
import { ProductFolderNotFound } from '@products/application/exceptions';
import { productTreeWorld } from '@products/application/support/product-tree-fixtures';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { ProductFolderEdited } from '@products/domain/events/product-folder-edited.event';
import { ProductFullNameChanged } from '@products/domain/events/product-full-name-changed.event';
import { ProductFullNameTaken } from '@products/domain/exceptions/product-full-name-taken.exception';
import { ProductTreeCodeTaken } from '@products/domain/exceptions/product-tree-code-taken.exception';
import { ProductTreeNameTaken } from '@products/domain/exceptions/product-tree-name-taken.exception';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

import { EditProductFolderCommand } from './edit-product-folder.command';
import { EditProductFolderHandler } from './edit-product-folder.handler';

/** «شبکه › UTP › مس › 0.42 › LEGRAND» and «شبکه › UTP › مس › NEXANS». */
function makeSut() {
  const world = productTreeWorld();
  const sut = new EditProductFolderHandler(
    world.folders,
    world.products,
    world.tree,
    world.lock,
    world.recordDependencies,
    world.unitOfWork,
  );
  const { folders, productIn } = world;
  const network = folders.seedUnder(null, 'شبکه', '02');
  const utp = folders.seedUnder(network, 'UTP', '003');
  const copper = folders.seedUnder(utp, 'مس', '4');
  const gauge = folders.seedUnder(copper, '0.42', '001');
  const legrand = productIn(gauge, 'LEGRAND', '7');
  const nexans = productIn(copper, 'NEXANS', '8');
  return { ...world, sut, network, utp, copper, legrand, nexans };
}

const editOf = (
  folderId: Identity,
  name: string,
  /** Absent, it keeps the one it has (issue #148). */
  code?: string,
  applyToRelatedRecords = ApplyToRelatedRecords.notAsked(),
) =>
  new EditProductFolderCommand(
    folderId,
    TreeNodeName.fromString(name),
    code === undefined ? undefined : TreeNodeCode.fromString(code),
    applyToRelatedRecords,
  );

const systemAdminsCorrection = () =>
  ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true);

describe('EditProductFolderHandler', () => {
  it('renames and re-codes a folder, recording one ProductFolderEdited', async () => {
    const { sut, folders, network } = makeSut();

    await sut.execute(editOf(network.id, 'شبکه‌ها', '03'));

    expect(network.name().asString()).toBe('شبکه‌ها');
    expect(network.code().asString()).toBe('03');
    expect(folders.savedEvents).toEqual([
      new ProductFolderEdited(
        network.id.asString(),
        'شبکه',
        'شبکه‌ها',
        '02',
        '03',
      ),
    ]);
  });

  // Review Focus 3, in memory.
  it('gives every product below, three levels down included, its new full name and code, recording the change for each', async () => {
    const { sut, products, network, legrand, nexans } = makeSut();

    await sut.execute(editOf(network.id, 'شبکه‌ها', '03'));

    expect(legrand.fullName()).toBe('شبکه‌ها UTP مس 0.42 LEGRAND');
    expect(legrand.fullCode()).toBe('03/003/4/001/7');
    expect(nexans.fullName()).toBe('شبکه‌ها UTP مس NEXANS');
    expect(nexans.fullCode()).toBe('03/003/4/8');
    expect(products.savedEvents).toEqual(
      expect.arrayContaining([
        new ProductFullNameChanged(
          legrand.id.asString(),
          'شبکه UTP مس 0.42 LEGRAND',
          'شبکه‌ها UTP مس 0.42 LEGRAND',
          '02/003/4/001/7',
          '03/003/4/001/7',
          network.id.asString(),
        ),
        new ProductFullNameChanged(
          nexans.id.asString(),
          'شبکه UTP مس NEXANS',
          'شبکه‌ها UTP مس NEXANS',
          '02/003/4/8',
          '03/003/4/8',
          network.id.asString(),
        ),
      ]),
    );
    expect(products.savedEvents).toHaveLength(2);
  });

  // Issue #141: its full name is the name typed, wherever it sits.
  it('leaves a product named by hand below its full name, giving it its new full code', async () => {
    const { sut, products, productIn, network, utp } = makeSut();
    const manual = productIn(utp, 'کابل لگراند', '9', ProductNaming.manual());

    await sut.execute(editOf(network.id, 'شبکه‌ها', '03'));

    expect(manual.fullName()).toBe('کابل لگراند');
    expect(manual.fullCode()).toBe('03/003/9');
    expect(products.savedEvents).toEqual(
      expect.arrayContaining([
        new ProductFullNameChanged(
          manual.id.asString(),
          'کابل لگراند',
          'کابل لگراند',
          '02/003/9',
          '03/003/9',
          network.id.asString(),
        ),
      ]),
    );
  });

  it('leaves products in other branches as they are', async () => {
    const { sut, folders, productIn, network } = makeSut();
    const power = folders.seedUnder(null, 'قدرت', '01');
    const elsewhere = productIn(power, 'NYY', '1');

    await sut.execute(editOf(network.id, 'شبکه‌ها', '03'));

    expect(elsewhere.fullName()).toBe('قدرت NYY');
  });

  it('takes the structure lock exclusive, then the children of its parent', async () => {
    const { sut, lock, utp, network } = makeSut();

    await sut.execute(editOf(utp.id, 'FTP'));

    expect(lock.taken).toEqual([
      'structure:exclusive',
      `parent:${network.id.asString()}`,
    ]);
  });

  it('takes the tree-wide structure lock before reading anything', async () => {
    const world = makeSut();
    world.lock.refuseStructure();

    await expect(
      world.sut.execute(editOf(Identity.new(), 'X')),
    ).rejects.toThrow(RecordingProductTreeLock.REFUSED);
  });

  // A standard BOM registered while the edit decides would keep the old full
  // name: every product below is locked against a snapshot before the edit
  // asks whether any is in use.
  it('locks every product below against snapshots before it asks whether any is in use', async () => {
    const { sut, lockObserver, network, legrand, nexans } = makeSut();

    await sut.execute(editOf(network.id, 'شبکه‌ها', '03'));

    expect(lockObserver.lockedWhenFirstAsked).toEqual(
      expect.arrayContaining([legrand.id, nexans.id]),
    );
  });

  it('saves no product below whose full name and code the edit leaves as they are', async () => {
    const { sut, products, network } = makeSut();

    await sut.execute(editOf(network.id, 'شبکه', '02'));

    expect(products.saved).toEqual([]);
  });

  it('refuses a name a sibling product has, changing nothing', async () => {
    const { sut, folders, productIn, network, utp, legrand } = makeSut();
    productIn(network, 'FTP', '9');

    await expect(sut.execute(editOf(utp.id, 'FTP'))).rejects.toThrow(
      ProductTreeNameTaken.of('FTP'),
    );
    expect(utp.name().asString()).toBe('UTP');
    expect(legrand.fullName()).toBe('شبکه UTP مس 0.42 LEGRAND');
    expect(folders.savedEvents).toEqual([]);
  });

  it('refuses a code a sibling folder has', async () => {
    const { sut, folders, network, utp } = makeSut();
    folders.seedUnder(network, 'FTP', '05');

    await expect(sut.execute(editOf(utp.id, 'UTP', '05'))).rejects.toThrow(
      ProductTreeCodeTaken.of('05'),
    );
  });

  it('refuses giving a product below the full name of a product elsewhere, changing nothing', async () => {
    const { sut, folders, productIn } = makeSut();
    const drums = folders.seedUnder(null, 'قرقره', '06');
    const below = productIn(drums, 'NEXANS', '2');
    // A name with a space: «کابل NEXANS» at the root.
    productIn(null, 'کابل NEXANS', 'R-1');

    await expect(sut.execute(editOf(drums.id, 'کابل', '06'))).rejects.toThrow(
      ProductFullNameTaken.of('کابل NEXANS'),
    );
    expect(drums.name().asString()).toBe('قرقره');
    expect(below.fullName()).toBe('قرقره NEXANS');
    expect(folders.savedEvents).toEqual([]);
  });

  // Issue #148: how a folder with a tmp code is renamed — its code isn't sent.
  it('keeps its code, a tmp one too, when none is given', async () => {
    const { sut, folders, productIn } = makeSut();
    const old = folders.seedUnder(null, 'قدیمی', 'tmp-3');
    const below = productIn(old, 'NYY', '01');

    await sut.execute(editOf(old.id, 'قدرت'));

    expect(old.code().asString()).toBe('tmp-3');
    expect(below.fullName()).toBe('قدرت NYY');
    expect(below.fullCode()).toBe('tmp-3/01');
    expect(folders.savedEvents).toEqual([
      new ProductFolderEdited(
        old.id.asString(),
        'قدیمی',
        'قدرت',
        'tmp-3',
        'tmp-3',
      ),
    ]);
  });

  it('refuses an unknown folder', async () => {
    const { sut } = makeSut();
    const unknown = Identity.new();

    await expect(sut.execute(editOf(unknown, 'X'))).rejects.toThrow(
      ProductFolderNotFound.withId(unknown.asString()),
    );
  });

  describe('while a product below it is in use', () => {
    it('refuses the edit, naming the products in use and their standard BOMs, changing nothing', async () => {
      const { sut, inUse, folders, network, legrand } = makeSut();
      inUse(legrand, 'MI-100');

      const refusal = sut.execute(editOf(network.id, 'شبکه‌ها', '03'));

      await expect(refusal).rejects.toBeInstanceOf(RecordHasDependents);
      await expect(refusal).rejects.toMatchObject({
        reference: { type: 'ProductFolder', id: network.id.asString() },
        dependents: [
          {
            kind: 'product-in-use',
            count: 1,
            names: ['شبکه UTP مس 0.42 LEGRAND'],
          },
          { kind: 'standard-bom', count: 1, names: ['MI-100'] },
        ],
      });
      expect(network.name().asString()).toBe('شبکه');
      expect(legrand.fullName()).toBe('شبکه UTP مس 0.42 LEGRAND');
      expect(folders.savedEvents).toEqual([]);
    });

    it('refuses the System Admin without confirmation, and Management asking for it', async () => {
      const { sut, inUse, network, legrand } = makeSut();
      inUse(legrand);

      await expect(
        sut.execute(editOf(network.id, 'شبکه‌ها', '03')),
      ).rejects.toBeInstanceOf(RecordHasDependents);
      await expect(
        sut.execute(
          editOf(
            network.id,
            'شبکه‌ها',
            '03',
            ApplyToRelatedRecords.askedBy(Role.Management, true),
          ),
        ),
      ).rejects.toBeInstanceOf(RecordHasDependents);
    });

    it('accepts a folder above none of its products in use being edited', async () => {
      const { sut, inUse, folders, productIn, network, legrand } = makeSut();
      inUse(legrand);
      const power = folders.seedUnder(null, 'قدرت', '01');
      productIn(power, 'NYY', '1');

      await expect(
        sut.execute(editOf(power.id, 'قدرت‌ها', '01')),
      ).resolves.toBeUndefined();
      expect(network.name().asString()).toBe('شبکه');
    });

    it("saves the System Admin's confirmed correction and carries each product's new full name and code into its snapshots", async () => {
      const { sut, inUse, propagator, network, legrand, nexans } = makeSut();
      inUse(legrand);

      await sut.execute(
        editOf(network.id, 'شبکه‌ها', '03', systemAdminsCorrection()),
      );

      expect(network.name().asString()).toBe('شبکه‌ها');
      const products = propagator.propagated.filter(
        ({ reference }) => reference.type === 'Product',
      );
      expect(products).toEqual(
        expect.arrayContaining([
          {
            reference: { type: 'Product', id: legrand.id.asString() },
            correction: {
              name: 'شبکه‌ها UTP مس 0.42 LEGRAND',
              code: '03/003/4/001/7',
            },
          },
          {
            reference: { type: 'Product', id: nexans.id.asString() },
            correction: {
              name: 'شبکه‌ها UTP مس NEXANS',
              code: '03/003/4/8',
            },
          },
        ]),
      );
      expect(products).toHaveLength(2);
      expect(propagator.previousFields).toEqual(
        expect.arrayContaining([
          { name: 'شبکه UTP مس 0.42 LEGRAND', code: '02/003/4/001/7' },
        ]),
      );
    });

    it('carries only the full name when the correction keeps the code', async () => {
      const { sut, inUse, propagator, utp, legrand } = makeSut();
      inUse(legrand);

      await sut.execute(
        editOf(utp.id, 'FTP', undefined, systemAdminsCorrection()),
      );

      expect(
        propagator.propagated.find(
          ({ reference }) => reference.id === legrand.id.asString(),
        )?.correction,
      ).toEqual({ name: 'شبکه FTP مس 0.42 LEGRAND' });
    });

    // Issue #141.
    it('carries only the new full code of a product named by hand below it', async () => {
      const { sut, inUse, productIn, propagator, network, utp } = makeSut();
      const manual = inUse(
        productIn(utp, 'کابل لگراند', '9', ProductNaming.manual()),
      );

      await sut.execute(
        editOf(network.id, 'شبکه‌ها', '03', systemAdminsCorrection()),
      );

      expect(manual.fullName()).toBe('کابل لگراند');
      expect(
        propagator.propagated.find(
          ({ reference }) => reference.id === manual.id.asString(),
        )?.correction,
      ).toEqual({ code: '03/003/9' });
    });

    it("still holds the System Admin's correction to the sibling namespace", async () => {
      const { sut, inUse, folders, propagator, network, utp, legrand } =
        makeSut();
      inUse(legrand);
      folders.seedUnder(network, 'FTP', '005');

      await expect(
        sut.execute(editOf(utp.id, 'FTP', undefined, systemAdminsCorrection())),
      ).rejects.toBeInstanceOf(ProductTreeNameTaken);
      expect(propagator.propagated).toEqual([]);
    });
  });
});
