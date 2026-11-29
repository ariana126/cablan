import { Identity } from '@framework/domain';
import { ProductFolderNotFound } from '@products/application/exceptions';
import { productTreeWorld } from '@products/application/support/product-tree-fixtures';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { ProductFolderRegistered } from '@products/domain/events/product-folder-registered.event';
import { ProductCannotHaveChildren } from '@products/domain/exceptions/product-cannot-have-children.exception';
import { ProductTreeCodeTaken } from '@products/domain/exceptions/product-tree-code-taken.exception';
import { ProductTreeNameTaken } from '@products/domain/exceptions/product-tree-name-taken.exception';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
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

const command = (parentId: Identity | null, name: string, code: string) =>
  new RegisterProductFolderCommand(
    parentId,
    TreeNodeName.fromString(name),
    TreeNodeCode.fromString(code),
  );

describe('RegisterProductFolderHandler', () => {
  it('registers a folder at the root and answers its id', async () => {
    const { sut, folders } = makeSut();

    const id = await sut.execute(command(null, 'شبکه', '02'));

    const folder = await folders.get(Identity.fromString(id));
    expect(folder.parentId()).toBeNull();
    expect(folders.savedEvents).toEqual([
      new ProductFolderRegistered(id, null, 'شبکه', '02', 'شبکه', '02'),
    ]);
  });

  it('registers a folder under another, recording its full name and code', async () => {
    const { sut, folders } = makeSut();
    const network = folders.seedUnder(null, 'شبکه', '02');

    const id = await sut.execute(command(network.id, 'UTP', '003'));

    const folder = await folders.get(Identity.fromString(id));
    expect(folder.parentId()).toEqual(network.id);
    expect(folders.savedEvents).toEqual([
      new ProductFolderRegistered(
        id,
        network.id.asString(),
        'UTP',
        '003',
        'شبکه UTP',
        '02/003',
      ),
    ]);
  });

  it('takes the structure lock shared, then the children of the parent it registers under', async () => {
    const { sut, folders, lock } = makeSut();
    const network = folders.seedUnder(null, 'شبکه', '02');

    await sut.execute(command(network.id, 'UTP', '003'));
    await sut.execute(command(null, 'قدرت', '01'));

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
      world.sut.execute(command(Identity.new(), 'مس', '4')),
    ).rejects.toThrow(RecordingProductTreeLock.REFUSED);
  });

  it('refuses a name a product under the same parent has, registering nothing', async () => {
    const { sut, folders, productIn } = makeSut();
    const network = folders.seedUnder(null, 'شبکه', '02');
    productIn(network, 'مس', '4');

    await expect(sut.execute(command(network.id, 'مس', '5'))).rejects.toThrow(
      ProductTreeNameTaken.of('مس'),
    );
    expect(folders.savedEvents).toEqual([]);
  });

  it('refuses a code a folder under the same parent has', async () => {
    const { sut, folders } = makeSut();
    folders.seedUnder(null, 'شبکه', '02');

    await expect(sut.execute(command(null, 'قدرت', '02'))).rejects.toThrow(
      ProductTreeCodeTaken.of('02'),
    );
  });

  it('accepts a name and code another branch has', async () => {
    const { sut, folders } = makeSut();
    const network = folders.seedUnder(null, 'شبکه', '02');
    const power = folders.seedUnder(null, 'قدرت', '01');
    folders.seedUnder(power, 'مس', '4');

    await expect(sut.execute(command(network.id, 'مس', '4'))).resolves.toEqual(
      expect.any(String),
    );
  });

  it('refuses an unknown parent as a folder not found', async () => {
    const { sut } = makeSut();
    const unknown = Identity.new();

    await expect(sut.execute(command(unknown, 'مس', '4'))).rejects.toThrow(
      ProductFolderNotFound.withId(unknown.asString()),
    );
  });

  it('refuses a product as the parent', async () => {
    const { sut, productIn } = makeSut();
    const product = productIn(null, 'کابل NYY', 'TMP-1');

    await expect(sut.execute(command(product.id, 'مس', '4'))).rejects.toThrow(
      ProductCannotHaveChildren.of(product.id.asString()),
    );
  });
});
