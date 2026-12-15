import { ProductAttributeNameTaken } from '@products/application/exceptions';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { ProductAttributeRenamed } from '@products/domain/events/product-attribute-renamed.event';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

import { RenameProductAttributeCommand } from './rename-product-attribute.command';
import { RenameProductAttributeHandler } from './rename-product-attribute.handler';

function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  const sut = new RenameProductAttributeHandler(
    world.attributes,
    world.classifications,
    world.lock,
    world.unitOfWork,
  );
  const rename = (from: string, to: string) =>
    sut.execute(
      new RenameProductAttributeCommand(
        world.identity(from),
        TreeNodeName.fromString(to),
      ),
    );
  return { world, rename };
}

describe('RenameProductAttributeHandler', () => {
  it('renames an attribute products use, changing none of them', async () => {
    const { world, rename } = makeSut();
    world.inUse(
      await world.product('کابل شبکه', [
        'مس',
        '0.52',
        'ساده',
        'U/FTP',
        'Legrand',
      ]),
    );
    const id = world.idOf('مارک');

    await rename('مارک', 'برند');

    expect(world.attributes.savedEvents).toEqual([
      new ProductAttributeRenamed(id, 'مارک', 'برند'),
    ]);
    expect(world.products.saved).toEqual([]);
  });

  it('refuses a name another attribute has, but not its own', async () => {
    const { rename } = makeSut();

    await expect(rename('مارک', 'نوع کابل')).rejects.toThrow(
      ProductAttributeNameTaken.of('نوع کابل'),
    );
    await expect(rename('مارک', 'مارک')).resolves.toBeUndefined();
  });
});
