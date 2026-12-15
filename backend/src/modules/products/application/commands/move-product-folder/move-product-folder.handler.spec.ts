import { RecordHasDependents } from '@framework/application';
import { Identity } from '@framework/domain';
import { ProductFolderNotFound } from '@products/application/exceptions';
import { productTreeWorld } from '@products/application/support/product-tree-fixtures';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { ProductFolderMoved } from '@products/domain/events/product-folder-moved.event';
import { ProductFullNameChanged } from '@products/domain/events/product-full-name-changed.event';
import { ProductCannotHaveChildren } from '@products/domain/exceptions/product-cannot-have-children.exception';
import { ProductFolderMoveIntoItself } from '@products/domain/exceptions/product-folder-move-into-itself.exception';
import { ProductFullNameTaken } from '@products/domain/exceptions/product-full-name-taken.exception';
import { ProductTreeNameTaken } from '@products/domain/exceptions/product-tree-name-taken.exception';
import { ProductTreeParentFull } from '@products/domain/exceptions/product-tree-parent-full.exception';
import { ProductNaming } from '@products/domain/value/product-naming.vo';

import { MoveProductFolderCommand } from './move-product-folder.command';
import { MoveProductFolderHandler } from './move-product-folder.handler';

/** «شبکه › UTP › مس › LEGRAND» and an empty «قدرت». */
function makeSut() {
  const world = productTreeWorld();
  const sut = new MoveProductFolderHandler(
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
  const legrand = productIn(copper, 'LEGRAND', '7');
  const power = folders.seedUnder(null, 'قدرت', '01');
  return { ...world, sut, network, utp, copper, legrand, power };
}

describe('MoveProductFolderHandler', () => {
  it('moves a folder, with everything below it, recording one ProductFolderMoved', async () => {
    const { sut, folders, products, network, utp, power, legrand } = makeSut();

    await sut.execute(new MoveProductFolderCommand(utp.id, power.id));

    expect(utp.parentId()).toEqual(power.id);
    expect(legrand.fullName()).toBe('قدرت UTP مس LEGRAND');
    expect(legrand.fullCode()).toBe('01/01/4/7');
    expect(folders.savedEvents).toEqual([
      new ProductFolderMoved(
        utp.id.asString(),
        network.id.asString(),
        power.id.asString(),
        'شبکه',
        'قدرت',
        '003',
        '01',
      ),
    ]);
    expect(products.savedEvents).toEqual([
      new ProductFullNameChanged(
        legrand.id.asString(),
        'شبکه UTP مس LEGRAND',
        'قدرت UTP مس LEGRAND',
        '02/003/4/7',
        '01/01/4/7',
        utp.id.asString(),
      ),
    ]);
  });

  // Issue #141.
  it('leaves a product named by hand below the moved folder its full name, giving it its new full code', async () => {
    const { sut, productIn, utp, copper, power } = makeSut();
    const manual = productIn(
      copper,
      'کابل لگراند',
      '9',
      ProductNaming.manual(),
    );

    await sut.execute(new MoveProductFolderCommand(utp.id, power.id));

    expect(manual.fullName()).toBe('کابل لگراند');
    expect(manual.fullCode()).toBe('01/01/4/9');
  });

  it('moves a folder to the root, coded after the nodes there', async () => {
    const { sut, utp, legrand } = makeSut();

    await sut.execute(new MoveProductFolderCommand(utp.id, null));

    expect(utp.parentId()).toBeNull();
    expect(legrand.fullCode()).toBe('03/4/7');
  });

  it('takes the structure lock exclusive first, then the source and destination parents', async () => {
    const { sut, lock, network, utp, power } = makeSut();

    await sut.execute(new MoveProductFolderCommand(utp.id, power.id));

    expect(lock.taken).toEqual([
      'structure:exclusive',
      `parent:${network.id.asString()}`,
      `parent:${power.id.asString()}`,
    ]);
  });

  it('takes the tree-wide structure lock before reading anything', async () => {
    const world = makeSut();
    world.lock.refuseStructure();

    await expect(
      world.sut.execute(new MoveProductFolderCommand(Identity.new(), null)),
    ).rejects.toThrow(RecordingProductTreeLock.REFUSED);
  });

  it('locks every product below against snapshots before it asks whether any is in use', async () => {
    const { sut, lockObserver, utp, power, legrand } = makeSut();

    await sut.execute(new MoveProductFolderCommand(utp.id, power.id));

    expect(lockObserver.lockedWhenFirstAsked).toEqual([legrand.id]);
  });

  // Review Focus 4.
  it('refuses moving a folder into its grandchild, changing nothing', async () => {
    const { sut, folders, network, copper, legrand } = makeSut();

    await expect(
      sut.execute(new MoveProductFolderCommand(network.id, copper.id)),
    ).rejects.toThrow(ProductFolderMoveIntoItself.of(network.id.asString()));
    expect(network.parentId()).toBeNull();
    expect(legrand.fullName()).toBe('شبکه UTP مس LEGRAND');
    expect(folders.savedEvents).toEqual([]);
  });

  it('refuses moving a folder into itself', async () => {
    const { sut, utp } = makeSut();

    await expect(
      sut.execute(new MoveProductFolderCommand(utp.id, utp.id)),
    ).rejects.toBeInstanceOf(ProductFolderMoveIntoItself);
  });

  it('refuses a destination where a product has its name', async () => {
    const { sut, productIn, utp, power } = makeSut();
    productIn(power, 'UTP', '9');

    await expect(
      sut.execute(new MoveProductFolderCommand(utp.id, power.id)),
    ).rejects.toThrow(ProductTreeNameTaken.of('UTP'));
  });

  // Issue #148: the destination gives it its code.
  it('takes the smallest free code of its destination, whatever it was coded', async () => {
    const { sut, folders, productIn, power } = makeSut();
    folders.seedUnder(power, 'NYY', '01');
    productIn(power, 'NYM', '03');
    const old = folders.seedUnder(null, 'قدیمی', 'tmp-4');

    await sut.execute(new MoveProductFolderCommand(old.id, power.id));

    expect(old.code().asString()).toBe('02');
  });

  it('refuses a destination whose 99 codes are taken, changing nothing', async () => {
    const { sut, folders, fill, utp, power, legrand } = makeSut();
    fill(power);

    await expect(
      sut.execute(new MoveProductFolderCommand(utp.id, power.id)),
    ).rejects.toThrow(ProductTreeParentFull.of(power.id.asString()));
    expect(utp.code().asString()).toBe('003');
    expect(legrand.fullCode()).toBe('02/003/4/7');
    expect(folders.savedEvents).toEqual([]);
  });

  it('refuses a move giving a product below the full name of a product elsewhere', async () => {
    const { sut, productIn, utp, power, legrand } = makeSut();
    productIn(power, 'UTP مس LEGRAND', 'X');

    await expect(
      sut.execute(new MoveProductFolderCommand(utp.id, power.id)),
    ).rejects.toThrow(ProductFullNameTaken.of('قدرت UTP مس LEGRAND'));
    expect(legrand.fullName()).toBe('شبکه UTP مس LEGRAND');
  });

  it('refuses a product as the destination, and an unknown one', async () => {
    const { sut, utp, legrand } = makeSut();
    const unknown = Identity.new();

    await expect(
      sut.execute(new MoveProductFolderCommand(utp.id, legrand.id)),
    ).rejects.toThrow(ProductCannotHaveChildren.of(legrand.id.asString()));
    await expect(
      sut.execute(new MoveProductFolderCommand(utp.id, unknown)),
    ).rejects.toThrow(ProductFolderNotFound.withId(unknown.asString()));
  });

  it('refuses an unknown folder', async () => {
    const { sut, power } = makeSut();
    const unknown = Identity.new();

    await expect(
      sut.execute(new MoveProductFolderCommand(unknown, power.id)),
    ).rejects.toThrow(ProductFolderNotFound.withId(unknown.asString()));
  });

  // No System Admin exception: a folder in use is never moved, by anyone —
  // the command carries no confirmation to ask with.
  it('refuses moving a folder above a product in use, changing nothing', async () => {
    const { sut, inUse, folders, utp, power, legrand } = makeSut();
    inUse(legrand, 'MI-100');

    const refusal = sut.execute(new MoveProductFolderCommand(utp.id, power.id));

    await expect(refusal).rejects.toBeInstanceOf(RecordHasDependents);
    await expect(refusal).rejects.toMatchObject({
      reference: { type: 'ProductFolder', id: utp.id.asString() },
      dependents: [
        { kind: 'product-in-use', count: 1, names: ['شبکه UTP مس LEGRAND'] },
        { kind: 'standard-bom', count: 1, names: ['MI-100'] },
      ],
    });
    expect(utp.parentId()).not.toEqual(power.id);
    expect(folders.savedEvents).toEqual([]);
  });

  it('moving a folder to the parent it has changes nothing and records nothing', async () => {
    const { sut, folders, products, network, utp } = makeSut();

    await sut.execute(new MoveProductFolderCommand(utp.id, network.id));

    expect(utp.code().asString()).toBe('003');
    expect(folders.savedEvents).toEqual([]);
    expect(products.saved).toEqual([]);
  });
});
