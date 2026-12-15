import { Identity, Role } from '@framework/domain';
import {
  ProductClassificationChangeUnconfirmed,
  ProductFamilyNameTaken,
  ProductFamilyNotFound,
} from '@products/application/exceptions';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { ProductFamilyEdited } from '@products/domain/events/product-family-edited.event';
import { ProductFamilyStructureIncomplete } from '@products/domain/exceptions/product-family-structure-incomplete.exception';
import { ProductTreeParentFull } from '@products/domain/exceptions/product-tree-parent-full.exception';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

import { EditProductFamilyCommand } from './edit-product-family.command';
import { EditProductFamilyHandler } from './edit-product-family.handler';

const SWAPPED = ['مقطع هادی', 'جنس هادی', 'نوع کابل', 'ساختار کابل', 'مارک'];

function makeSut(world = ProductClassificationWorld.withNetworkCable()) {
  const sut = new EditProductFamilyHandler(
    world.families,
    world.products,
    world.classifications,
    world.structure,
    world.lock,
    world.unitOfWork,
  );
  const edit = (
    changes: { name?: string; treeOrder?: string[]; nameOrder?: string[] },
    {
      role = Role.FactoryManager,
      confirmed = false,
      family = 'کابل شبکه',
    } = {},
  ) =>
    sut.execute(
      new EditProductFamilyCommand(
        world.familyNamed(family).id,
        {
          name:
            changes.name === undefined
              ? undefined
              : TreeNodeName.fromString(changes.name),
          treeOrder: changes.treeOrder && world.identities(changes.treeOrder),
          nameOrder: changes.nameOrder && world.identities(changes.nameOrder),
        },
        role,
        confirmed,
      ),
    );
  return { world, sut, edit };
}

const COPPER = ['مس', '0.52', 'ساده', 'U/FTP', 'Legrand'];

describe('EditProductFamilyHandler', () => {
  it('changes a family without products at once', async () => {
    const { world, edit } = makeSut();

    await edit({ name: 'کابل دیتا', treeOrder: SWAPPED });

    expect(world.families.savedEvents).toEqual([
      expect.any(ProductFamilyEdited),
    ]);
    expect(world.familyNamed('کابل دیتا').definition().treeOrder()).toEqual(
      world.ids(SWAPPED),
    );
  });

  it('asks to confirm a tree order moving products, though their names stay', async () => {
    const { world, edit } = makeSut();
    const product = await world.product('کابل شبکه', COPPER);

    await expect(edit({ treeOrder: SWAPPED })).rejects.toMatchObject({
      products: [
        {
          id: product.id.asString(),
          fullName: 'کابل شبکه مس 0.52 U/FTP Legrand',
          newFullName: 'کابل شبکه مس 0.52 U/FTP Legrand',
          newPath: ['کابل شبکه', '0.52', 'مس', 'ساده', 'U/FTP', 'Legrand'],
        },
      ],
    });
  });

  it('confirmed, moves every product to its new folders and leaves no empty one', async () => {
    const { world, edit } = makeSut();
    const product = await world.product('کابل شبکه', COPPER);
    const cca = await world.product('کابل شبکه', [
      'CCA',
      '0.50',
      'ساده',
      'U/UTP',
      'Legrand',
    ]);

    await edit({ treeOrder: SWAPPED }, { confirmed: true });

    expect(await world.pathOf(product)).toBe(
      'کابل شبکه › 0.52 › مس › ساده › U/FTP › Legrand',
    );
    expect(product.fullName().asString()).toBe(
      'کابل شبکه مس 0.52 U/FTP Legrand',
    );
    expect(product.fullCode()).toBe('01/01/01/01/01/01/01');
    expect(cca.fullCode()).toBe('01/02/01/01/01/01/01');
    // The family's, and five for each product.
    expect(await world.folderNames()).toHaveLength(11);
  });

  it('carries its new name into every product but those named by hand', async () => {
    const { world, edit } = makeSut();
    const product = await world.product('کابل شبکه', COPPER);
    const manual = await world.product('کابل شبکه', COPPER, 'کابل ویژه');

    await edit({ name: 'کابل دیتا' }, { confirmed: true });

    expect(product.fullName().asString()).toBe(
      'کابل دیتا مس 0.52 U/FTP Legrand',
    );
    expect(manual.fullName().asString()).toBe('کابل ویژه');
    expect(await world.pathOf(manual)).toBe(
      'کابل دیتا › مس › 0.52 › ساده › U/FTP › Legrand',
    );
  });

  it('lays names out in a new name order, moving nothing', async () => {
    const { world, edit } = makeSut();
    const product = await world.product('کابل شبکه', COPPER);
    const folder = product.folderId();

    await edit(
      {
        nameOrder: ['مارک', 'نوع کابل', 'جنس هادی', 'مقطع هادی', 'ساختار کابل'],
      },
      { confirmed: true },
    );

    expect(product.fullName().asString()).toBe(
      'کابل شبکه Legrand مس 0.52 U/FTP',
    );
    expect(product.folderId()).toEqual(folder);
  });

  it('refuses another family’s name, before asking to confirm', async () => {
    const { world, edit } = makeSut();
    await world.product('کابل شبکه', COPPER);
    world.family('کابل کواکسیال', ['مارک'], []);

    await expect(edit({ name: 'کابل کواکسیال' })).rejects.toBeInstanceOf(
      ProductFamilyNameTaken,
    );
    await expect(edit({ name: 'کابل شبکه' })).resolves.toBeUndefined();
  });

  // Review focus 2.
  it('refuses, whole, an order putting over 99 folders in one, changing nothing', async () => {
    const world = new ProductClassificationWorld();
    const sizes = Array.from({ length: 100 }, (_, index) => `s${index}`);
    world.attribute('جنس', 'مس', 'CCA');
    world.attribute('مقطع', ...sizes);
    world.family(
      'کابل',
      ['جنس', 'مقطع'],
      [
        { of: 'جنس', values: ['مس', 'CCA'] },
        { of: 'مقطع', values: sizes },
      ],
    );
    for (const [index, size] of sizes.entries()) {
      await world.product('کابل', [index < 50 ? 'مس' : 'CCA', size]);
    }
    const { edit } = makeSut(world);
    const folders = await world.folderNames();

    await expect(
      edit({ treeOrder: ['مقطع', 'جنس'] }, { confirmed: true, family: 'کابل' }),
    ).rejects.toBeInstanceOf(ProductTreeParentFull);

    expect(await world.folderNames()).toEqual(folders);
    expect(world.products.saved).toEqual([]);
    expect(world.familyNamed('کابل').definition().treeOrder()).toEqual(
      world.ids(['جنس', 'مقطع']),
    );
  });

  it('refuses an order while a branch leads nowhere, before asking what is in use', async () => {
    const { world, edit } = makeSut();
    world.inUse(await world.product('کابل شبکه', COPPER));
    world
      .familyNamed('کابل شبکه')
      .allowValues(
        world.idOf('مقطع هادی'),
        world.ids(['CCA']),
        [],
        await world.classifications.names(),
      );

    await expect(edit({ treeOrder: SWAPPED })).rejects.toEqual(
      ProductFamilyStructureIncomplete.at(['CCA']),
    );
  });

  it('refuses an unknown family', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(
        new EditProductFamilyCommand(Identity.new(), {}, Role.SystemAdmin),
      ),
    ).rejects.toBeInstanceOf(ProductFamilyNotFound);
  });

  it('does not take the System Admin’s word before it is given', async () => {
    const { world, edit } = makeSut();
    world.inUse(await world.product('کابل شبکه', COPPER));

    await expect(
      edit({ name: 'کابل دیتا' }, { role: Role.SystemAdmin }),
    ).rejects.toBeInstanceOf(ProductClassificationChangeUnconfirmed);
    expect(world.propagator.propagated).toEqual([]);
  });

  it('carries a confirmed new place into the related records as a new full code', async () => {
    const { world, edit } = makeSut();
    await world.product('کابل شبکه', COPPER);
    const cca = (size: string) =>
      world.product('کابل شبکه', ['CCA', size, 'ساده', 'U/UTP', 'Legrand']);
    await cca('0.50');
    const third = world.inUse(await cca('0.60'));
    expect(third.fullCode()).toBe('01/02/02/01/01/01/01');

    await edit(
      { treeOrder: SWAPPED },
      { role: Role.SystemAdmin, confirmed: true },
    );

    expect(world.propagator.propagated).toContainEqual({
      reference: { type: 'Product', id: third.id.asString() },
      correction: { code: '01/03/01/01/01/01/01' },
    });
  });
});
