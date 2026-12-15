import { ProductAttributeNameTaken } from '@products/application/exceptions';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

import { RegisterProductAttributeCommand } from './register-product-attribute.command';
import { RegisterProductAttributeHandler } from './register-product-attribute.handler';

function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  const sut = new RegisterProductAttributeHandler(
    world.attributes,
    world.classifications,
    world.lock,
    world.unitOfWork,
  );
  const register = (name: string) =>
    sut.execute(
      new RegisterProductAttributeCommand(TreeNodeName.fromString(name)),
    );
  return { world, register };
}

describe('RegisterProductAttributeHandler', () => {
  it('registers an attribute without values, answering its id', async () => {
    const { world, register } = makeSut();

    const id = await register('نوع بسته بندی');

    expect(world.idOf('نوع بسته بندی')).toBe(id);
    expect(world.lock.taken).toEqual(['structure:exclusive']);
  });

  it('refuses a name another attribute has', async () => {
    const { register } = makeSut();

    await expect(register('مارک')).rejects.toThrow(
      ProductAttributeNameTaken.of('مارک'),
    );
  });
});
