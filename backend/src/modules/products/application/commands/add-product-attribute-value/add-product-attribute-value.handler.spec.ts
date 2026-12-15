import { Identity } from '@framework/domain';
import { ProductAttributeNotFound } from '@products/application/exceptions';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { ProductAttributeValueNameTaken } from '@products/domain/exceptions/product-attribute-value-name-taken.exception';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

import { AddProductAttributeValueCommand } from './add-product-attribute-value.command';
import { AddProductAttributeValueHandler } from './add-product-attribute-value.handler';

function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  const sut = new AddProductAttributeValueHandler(
    world.attributes,
    world.classifications,
    world.lock,
    world.unitOfWork,
  );
  const add = (attributeId: Identity, name: string) =>
    sut.execute(
      new AddProductAttributeValueCommand(
        attributeId,
        TreeNodeName.fromString(name),
      ),
    );
  return { world, add };
}

describe('AddProductAttributeValueHandler', () => {
  it('adds a value, answering its id, allowed nowhere until a family allows it', async () => {
    const { world, add } = makeSut();

    const id = await add(world.identity('مارک'), 'Nexans');

    expect(world.idOf('Nexans')).toBe(id);
    expect(world.families.savedEvents).toEqual([]);
  });

  it('refuses a name another value of the attribute has', async () => {
    const { world, add } = makeSut();

    await expect(add(world.identity('مارک'), 'Legrand')).rejects.toThrow(
      ProductAttributeValueNameTaken.of('Legrand'),
    );
  });

  it('refuses an unknown attribute', async () => {
    const { add } = makeSut();

    await expect(add(Identity.new(), 'Nexans')).rejects.toBeInstanceOf(
      ProductAttributeNotFound,
    );
  });
});
