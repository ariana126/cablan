import { RecordHasDependents } from '@framework/application';
import { Identity } from '@framework/domain';
import { ProductFolderNotFound } from '@products/application/exceptions';
import { productTreeWorld } from '@products/application/support/product-tree-fixtures';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { ProductFolderDeleted } from '@products/domain/events/product-folder-deleted.event';

import { DeleteProductFolderCommand } from './delete-product-folder.command';
import { DeleteProductFolderHandler } from './delete-product-folder.handler';

/** «شبکه › UTP › مس», «شبکه › FTP» — no products. */
function makeSut() {
  const world = productTreeWorld();
  const sut = new DeleteProductFolderHandler(
    world.folders,
    world.products,
    world.tree,
    world.lock,
    world.unitOfWork,
  );
  const { folders } = world;
  const network = folders.seedUnder(null, 'شبکه', '02');
  const utp = folders.seedUnder(network, 'UTP', '003');
  const copper = folders.seedUnder(utp, 'مس', '4');
  const ftp = folders.seedUnder(network, 'FTP', '005');
  return { ...world, sut, network, utp, copper, ftp };
}

describe('DeleteProductFolderHandler', () => {
  it('deletes a folder with every folder below it, one ProductFolderDeleted each, deepest first', async () => {
    const { sut, folders, network, utp, copper, ftp } = makeSut();

    await sut.execute(new DeleteProductFolderCommand(network.id));

    expect(await folders.list()).toEqual([]);
    expect(folders.savedEvents).toHaveLength(4);
    expect(folders.savedEvents).toEqual(
      expect.arrayContaining([
        new ProductFolderDeleted(
          network.id.asString(),
          null,
          'شبکه',
          '02',
          'شبکه',
        ),
        new ProductFolderDeleted(
          utp.id.asString(),
          network.id.asString(),
          'UTP',
          '003',
          'شبکه UTP',
        ),
        new ProductFolderDeleted(
          copper.id.asString(),
          utp.id.asString(),
          'مس',
          '4',
          'شبکه UTP مس',
        ),
        new ProductFolderDeleted(
          ftp.id.asString(),
          network.id.asString(),
          'FTP',
          '005',
          'شبکه FTP',
        ),
      ]),
    );
    expect(folders.savedEvents.at(-1)).toMatchObject({
      folderId: network.id.asString(),
    });
  });

  it('leaves the folders outside the subtree', async () => {
    const { sut, folders, network, utp } = makeSut();

    await sut.execute(new DeleteProductFolderCommand(utp.id));

    const left = await folders.list();
    expect(left.map((folder) => folder.id)).toEqual(
      expect.arrayContaining([network.id]),
    );
    expect(left).toHaveLength(2);
  });

  it("locks its parent's children and every folder of the subtree", async () => {
    const { sut, lock, network, utp, copper } = makeSut();

    await sut.execute(new DeleteProductFolderCommand(utp.id));

    expect(lock.taken[0]).toBe('structure:exclusive');
    expect(lock.taken).toEqual(
      expect.arrayContaining([
        `parent:${network.id.asString()}`,
        `parent:${utp.id.asString()}`,
        `parent:${copper.id.asString()}`,
      ]),
    );
  });

  it('takes the tree-wide structure lock before reading anything', async () => {
    const world = makeSut();
    world.lock.refuseStructure();

    await expect(
      world.sut.execute(new DeleteProductFolderCommand(Identity.new())),
    ).rejects.toThrow(RecordingProductTreeLock.REFUSED);
  });

  it('refuses while any product sits below, in use or not, naming them by full name, deleting nothing', async () => {
    const { sut, folders, productIn, network, copper, ftp } = makeSut();
    productIn(copper, 'NEXANS', '8');
    productIn(ftp, 'BELDEN', '9');

    const refusal = sut.execute(new DeleteProductFolderCommand(network.id));

    await expect(refusal).rejects.toBeInstanceOf(RecordHasDependents);
    await expect(refusal).rejects.toMatchObject({
      reference: { type: 'ProductFolder', id: network.id.asString() },
      dependents: [
        {
          kind: 'product',
          count: 2,
          names: ['شبکه FTP BELDEN', 'شبکه UTP مس NEXANS'],
        },
      ],
    });
    expect(await folders.list()).toHaveLength(4);
    expect(folders.savedEvents).toEqual([]);
  });

  it('refuses an unknown folder', async () => {
    const { sut } = makeSut();
    const unknown = Identity.new();

    await expect(
      sut.execute(new DeleteProductFolderCommand(unknown)),
    ).rejects.toThrow(ProductFolderNotFound.withId(unknown.asString()));
  });
});
