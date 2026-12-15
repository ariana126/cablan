import { Identity } from '@framework/domain';
import {
  ProductAttributeNotFound,
  ProductFamilyNameTaken,
} from '@products/application/exceptions';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

import { RegisterProductFamilyCommand } from './register-product-family.command';
import { RegisterProductFamilyHandler } from './register-product-family.handler';

function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  const sut = new RegisterProductFamilyHandler(
    world.families,
    world.classifications,
    world.lock,
    world.unitOfWork,
  );
  const register = (name: string, attributeIds: readonly Identity[]) =>
    sut.execute(
      new RegisterProductFamilyCommand(
        TreeNodeName.fromString(name),
        attributeIds,
      ),
    );
  return { world, register };
}

describe('RegisterProductFamilyHandler', () => {
  it('registers a family on attributes others use, answering its id', async () => {
    const { world, register } = makeSut();

    const id = await register(
      'کابل کواکسیال',
      world.identities(['مارک', 'جنس هادی']),
    );

    const family = world.familyNamed('کابل کواکسیال');
    expect(family.id.asString()).toBe(id);
    expect(family.definition().treeOrder()).toEqual(
      world.ids(['مارک', 'جنس هادی']),
    );
    expect(await world.folderNames()).toEqual([]);
  });

  it('refuses a name another family has', async () => {
    const { register } = makeSut();

    await expect(register('کابل شبکه', [])).rejects.toThrow(
      ProductFamilyNameTaken.of('کابل شبکه'),
    );
  });

  it('refuses an unknown attribute', async () => {
    const { register } = makeSut();

    await expect(register('کابل', [Identity.new()])).rejects.toBeInstanceOf(
      ProductAttributeNotFound,
    );
  });
});
