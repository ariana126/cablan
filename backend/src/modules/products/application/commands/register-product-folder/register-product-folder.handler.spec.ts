import { Identity } from '@framework/domain';
import { ProductFolderNotFound } from '@products/application/exceptions';
import { productTreeWorld } from '@products/application/support/product-tree-fixtures';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { ProductFolderRegistered } from '@products/domain/events/product-folder-registered.event';
import { ProductCannotHaveChildren } from '@products/domain/exceptions/product-cannot-have-children.exception';
import { ProductTreeNameTaken } from '@products/domain/exceptions/product-tree-name-taken.exception';
import { ProductTreeParentFull } from '@products/domain/exceptions/product-tree-parent-full.exception';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

import { RegisterProductFolderCommand } from './register-product-folder.command';
import { RegisterProductFolderHandler } from './register-product-folder.handler';

function makeSut() {
  const world = productTreeWorld();
  const sut = new RegisterProductFolderHandler(
    world.folders,
    world.tree,
    world.lock,
    world.unitOfWork,
  );
  return { ...world, sut };
}

const command = (parentId: Identity | null, name: string) =>
  new RegisterProductFolderCommand(parentId, TreeNodeName.fromString(name));

describe('RegisterProductFolderHandler', () => {
  it('registers a folder at the root and answers its id', async () => {
    const { sut, folders } = makeSut();

    const id = await sut.execute(command(null, 'شبکه'));

    const folder = await folders.get(Identity.fromString(id));
    expect(folder.parentId()).toBeNull();
    expect(folders.savedEvents).toEqual([
      new ProductFolderRegistered(id, null, 'شبکه', '01', 'شبکه', '01'),
    ]);
  });

  it('registers a folder under another, recording its full name and code', async () => {
    const { sut, folders } = makeSut();
    const network = folders.seedUnder(null, 'شبکه', '02');

    const id = await sut.execute(command(network.id, 'UTP'));

    const folder = await folders.get(Identity.fromString(id));
    expect(folder.parentId()).toEqual(network.id);
    expect(folders.savedEvents).toEqual([
      new ProductFolderRegistered(
        id,
        network.id.asString(),
        'UTP',
        '01',
        'شبکه UTP',
        '02/01',
      ),
    ]);
  });

  it('takes the structure lock shared, then the children of the parent it registers under', async () => {
    const { sut, folders, lock } = makeSut();
    const network = folders.seedUnder(null, 'شبکه', '02');

    await sut.execute(command(network.id, 'UTP'));
    await sut.execute(command(null, 'قدرت'));

    expect(lock.taken).toEqual([
      'structure:shared',
      `parent:${network.id.asString()}`,
      'structure:shared',
      'parent:root',
    ]);
  });

  it('takes the tree-wide structure lock before reading anything', async () => {
    const world = makeSut();
    world.lock.refuseStructure();

    await expect(
      world.sut.execute(command(Identity.new(), 'مس')),
    ).rejects.toThrow(RecordingProductTreeLock.REFUSED);
  });

  it('refuses a name a product under the same parent has, registering nothing', async () => {
    const { sut, folders, productIn } = makeSut();
    const network = folders.seedUnder(null, 'شبکه', '02');
    productIn(network, 'مس', '4');

    await expect(sut.execute(command(network.id, 'مس'))).rejects.toThrow(
      ProductTreeNameTaken.of('مس'),
    );
    expect(folders.savedEvents).toEqual([]);
  });

  // Issue #148: folders and products share the numbers.
  it('gives it the smallest code no folder or product beside it has', async () => {
    const { sut, folders, productIn } = makeSut();
    folders.seedUnder(null, 'شبکه', '01');
    productIn(null, 'کابل NYY', '02');
    folders.seedUnder(null, 'قدیمی', 'tmp-3');

    const id = await sut.execute(command(null, 'قدرت'));

    const folder = await folders.get(Identity.fromString(id));
    expect(folder.code().asString()).toBe('03');
  });

  it('refuses a folder where all 99 codes are taken, at the root too', async () => {
    const { sut, folders, fill } = makeSut();
    const network = folders.seedUnder(null, 'شبکه', 'tmp-1');
    fill(network);
    fill(null);

    await expect(sut.execute(command(network.id, 'مس'))).rejects.toThrow(
      ProductTreeParentFull.of(network.id.asString()),
    );
    await expect(sut.execute(command(null, 'مس'))).rejects.toThrow(
      ProductTreeParentFull.of(null),
    );
    expect(folders.savedEvents).toEqual([]);
  });

  it('accepts a name another branch has, each parent numbering on its own', async () => {
    const { sut, folders } = makeSut();
    const network = folders.seedUnder(null, 'شبکه', '02');
    const power = folders.seedUnder(null, 'قدرت', '01');
    folders.seedUnder(power, 'مس', '4');

    await expect(sut.execute(command(network.id, 'مس'))).resolves.toEqual(
      expect.any(String),
    );
  });

  it('refuses an unknown parent as a folder not found', async () => {
    const { sut } = makeSut();
    const unknown = Identity.new();

    await expect(sut.execute(command(unknown, 'مس'))).rejects.toThrow(
      ProductFolderNotFound.withId(unknown.asString()),
    );
  });

  it('refuses a product as the parent', async () => {
    const { sut, productIn } = makeSut();
    const product = productIn(null, 'کابل NYY', 'TMP-1');

    await expect(sut.execute(command(product.id, 'مس'))).rejects.toThrow(
      ProductCannotHaveChildren.of(product.id.asString()),
    );
  });
});
