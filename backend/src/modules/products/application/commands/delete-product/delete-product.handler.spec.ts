import { RecordHasDependents } from '@framework/application';
import { EntityNotFound, Identity } from '@framework/domain';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';

import { DeleteProductCommand } from './delete-product.command';
import { DeleteProductHandler } from './delete-product.handler';

const COPPER = ['مس', '0.52', 'ساده', 'U/FTP', 'Legrand'];

function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  const sut = new DeleteProductHandler(
    world.products,
    world.tree,
    world.recordDependencies,
    world.lock,
    world.unitOfWork,
  );
  const remove = (id: Identity) => sut.execute(new DeleteProductCommand(id));
  return { world, remove };
}

describe('DeleteProductHandler', () => {
  it('deletes a product with the folders it leaves empty, up to the first still needed', async () => {
    const { world, remove } = makeSut();
    const product = await world.product('کابل شبکه', COPPER);
    await world.product('کابل شبکه', [
      'مس',
      '0.40',
      'ساده',
      'U/FTP',
      'Legrand',
    ]);

    await remove(product.id);

    expect(await world.products.find(product.id)).toBeNull();
    expect(await world.folderNames()).toEqual([
      'کابل شبکه 01',
      'مس 01',
      '0.40 02',
      'ساده 01',
      'U/FTP 01',
      'Legrand 01',
    ]);
    expect(world.folders.savedEvents).toEqual([]);
  });

  it('leaves no folder behind the last product of a family, its code free again', async () => {
    const { world, remove } = makeSut();
    const product = await world.product('کابل شبکه', COPPER);

    await remove(product.id);

    expect(await world.folderNames()).toEqual([]);
  });

  it('keeps the folder another product is in', async () => {
    const { world, remove } = makeSut();
    const product = await world.product('کابل شبکه', COPPER);
    await world.product('کابل شبکه', COPPER, 'کابل ویژه');

    await remove(product.id);

    expect(await world.folderNames()).toHaveLength(6);
  });

  it('deletes a product without a family, at the root', async () => {
    const { world, remove } = makeSut();
    const product = world.unclassified('کابل NYY *', 'TMP-1');

    await remove(product.id);

    expect(await world.products.find(product.id)).toBeNull();
  });

  it('refuses a product an MI references, keeping it and its folders', async () => {
    const { world, remove } = makeSut();
    const product = world.inUse(await world.product('کابل شبکه', COPPER));

    await expect(remove(product.id)).rejects.toBeInstanceOf(
      RecordHasDependents,
    );
    expect(await world.products.find(product.id)).not.toBeNull();
    expect(await world.folderNames()).toHaveLength(6);
  });

  it('refuses a product that does not exist', async () => {
    const { remove } = makeSut();

    await expect(remove(Identity.new())).rejects.toBeInstanceOf(EntityNotFound);
  });

  it('takes the structure lock exclusive before reading, and the product’s before asking what uses it', async () => {
    const { world, remove } = makeSut();
    const product = await world.product('کابل شبکه', COPPER);

    await remove(product.id);

    expect(world.lock.taken).toEqual(['structure:exclusive']);
    expect(world.lockObserver.lockedWhenFirstAsked).toEqual([product.id]);
    world.lock.refuseStructure();
    await expect(remove(Identity.new())).rejects.toThrow(
      RecordingProductTreeLock.REFUSED,
    );
  });
});
