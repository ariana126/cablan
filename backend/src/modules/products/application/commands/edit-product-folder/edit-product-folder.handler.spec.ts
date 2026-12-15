import {
  ApplyToRelatedRecords,
  RecordHasDependents,
} from '@framework/application';
import { Identity, Role } from '@framework/domain';
import { ProductFolderNotFound } from '@products/application/exceptions';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { ProductFolderEdited } from '@products/domain/events/product-folder-edited.event';
import { ProductFullNameChanged } from '@products/domain/events/product-full-name-changed.event';
import { ProductTreeCodeTaken } from '@products/domain/exceptions/product-tree-code-taken.exception';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

import { EditProductFolderCommand } from './edit-product-folder.command';
import { EditProductFolderHandler } from './edit-product-folder.handler';

/** «شبکه» (01) › «UTP» (01) and «FTP» (02) › «مس», a product in each. */
async function makeSut() {
  const world = new ProductClassificationWorld();
  world.attribute('ساختار کابل', 'UTP', 'FTP');
  world.attribute('جنس هادی', 'مس');
  world.family(
    'شبکه',
    ['ساختار کابل', 'جنس هادی'],
    [
      { of: 'ساختار کابل', values: ['UTP', 'FTP'] },
      { of: 'جنس هادی', values: ['مس'] },
    ],
  );
  const utp = await world.product('شبکه', ['UTP', 'مس']);
  const ftp = await world.product('شبکه', ['FTP', 'مس']);
  const folders = await world.folders.list();
  const folder = folders.find((each) => each.name().asString() === 'UTP');
  if (folder === undefined) {
    throw new Error('no folder (spec)');
  }
  const sut = new EditProductFolderHandler(
    world.folders,
    world.products,
    world.tree,
    world.lock,
    world.recordDependencies,
    world.unitOfWork,
  );
  const recode = (
    id: Identity,
    code: string,
    applyToRelatedRecords = ApplyToRelatedRecords.notAsked(),
  ) =>
    sut.execute(
      new EditProductFolderCommand(
        id,
        TreeNodeCode.fromString(code),
        applyToRelatedRecords,
      ),
    );
  return { world, recode, folder, utp, ftp };
}

describe('EditProductFolderHandler', () => {
  it('gives the folder its new code and every product below its new full code', async () => {
    const { world, recode, folder, utp, ftp } = await makeSut();

    await recode(folder.id, '05');

    expect(world.folders.savedEvents).toEqual([
      new ProductFolderEdited(folder.id.asString(), '01', '05'),
    ]);
    expect(world.products.savedEvents).toEqual([
      new ProductFullNameChanged(
        utp.id.asString(),
        'شبکه UTP مس',
        'شبکه UTP مس',
        '01/01/01/01',
        '01/05/01/01',
      ),
    ]);
    expect(ftp.fullCode()).toBe('01/02/01/01');
  });

  it('changes nothing for the code it has', async () => {
    const { world, recode, folder } = await makeSut();

    await recode(folder.id, '01');

    expect(world.folders.savedEvents).toEqual([]);
    expect(world.products.saved).toEqual([]);
  });

  it('refuses the code of a folder beside it, changing nothing', async () => {
    const { recode, folder, utp } = await makeSut();

    await expect(recode(folder.id, '02')).rejects.toThrow(
      ProductTreeCodeTaken.of('02'),
    );
    expect(folder.code().asString()).toBe('01');
    expect(utp.fullCode()).toBe('01/01/01/01');
  });

  it('refuses one with a product in use below it, unless it is the confirmed correction, carried into the related records', async () => {
    const { world, recode, folder, utp } = await makeSut();
    world.inUse(utp);

    await expect(recode(folder.id, '05')).rejects.toBeInstanceOf(
      RecordHasDependents,
    );
    await recode(
      folder.id,
      '05',
      ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true),
    );

    expect(world.propagator.propagated).toContainEqual({
      reference: { type: 'Product', id: utp.id.asString() },
      correction: { code: '01/05/01/01' },
    });
  });

  it('takes the structure lock exclusive before reading, and the products’ before asking what uses them', async () => {
    const { world, recode, folder, utp } = await makeSut();

    await recode(folder.id, '05');

    expect(world.lock.taken).toEqual(['structure:exclusive']);
    expect(world.lockObserver.lockedWhenFirstAsked).toEqual([utp.id]);
    world.lock.refuseStructure();
    await expect(recode(Identity.new(), '05')).rejects.toThrow(
      RecordingProductTreeLock.REFUSED,
    );
  });

  it('refuses an unknown folder', async () => {
    const { recode } = await makeSut();

    await expect(recode(Identity.new(), '05')).rejects.toBeInstanceOf(
      ProductFolderNotFound,
    );
  });
});
