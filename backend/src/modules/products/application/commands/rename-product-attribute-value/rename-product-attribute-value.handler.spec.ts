import { RecordHasDependents } from '@framework/application';
import { EntityNotFound, Identity, Role } from '@framework/domain';
import {
  ProductAttributeNotFound,
  ProductClassificationChangeUnconfirmed,
} from '@products/application/exceptions';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { ProductAttributeValueRenamed } from '@products/domain/events/product-attribute-value-renamed.event';
import { ProductFullNameChanged } from '@products/domain/events/product-full-name-changed.event';
import { ProductAttributeValueNameTaken } from '@products/domain/exceptions/product-attribute-value-name-taken.exception';
import { ProductFullNamesClash } from '@products/domain/exceptions/product-full-names-clash.exception';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

import { RenameProductAttributeValueCommand } from './rename-product-attribute-value.command';
import { RenameProductAttributeValueHandler } from './rename-product-attribute-value.handler';

function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  const sut = new RenameProductAttributeValueHandler(
    world.attributes,
    world.products,
    world.classifications,
    world.structure,
    world.lock,
    world.unitOfWork,
  );
  const rename = (
    attribute: string,
    value: string,
    name: string,
    role: Role = Role.FactoryManager,
    confirmed = false,
  ) =>
    sut.execute(
      new RenameProductAttributeValueCommand(
        world.identity(attribute),
        world.identity(value),
        TreeNodeName.fromString(name),
        role,
        confirmed,
      ),
    );
  const copper = () =>
    world.product('کابل شبکه', ['مس', '0.52', 'ساده', 'U/FTP', 'Legrand']);
  const cca = () =>
    world.product('کابل شبکه', ['CCA', '0.50', 'ساده', 'U/UTP', 'Legrand']);
  return { world, sut, rename, copper, cca };
}

describe('RenameProductAttributeValueHandler', () => {
  it('renames a value no product has at once', async () => {
    const { world, rename } = makeSut();

    await rename('جنس هادی', 'CCA', 'آلومینیوم');

    expect(world.attributes.savedEvents).toEqual([
      new ProductAttributeValueRenamed(
        world.idOf('جنس هادی'),
        'جنس هادی',
        'CCA',
        'آلومینیوم',
      ),
    ]);
  });

  it('lists what it would do to every product it alters, changing nothing until confirmed', async () => {
    const { world, rename, copper, cca } = makeSut();
    const product = await copper();
    await cca();

    await expect(rename('جنس هادی', 'مس', 'مسی')).rejects.toEqual(
      ProductClassificationChangeUnconfirmed.of([
        {
          id: product.id.asString(),
          fullName: 'کابل شبکه مس 0.52 U/FTP Legrand',
          newFullName: 'کابل شبکه مسی 0.52 U/FTP Legrand',
          fullCode: '01/01/01/01/01/01/01',
          newFullCode: '01/01/01/01/01/01/01',
          path: ['کابل شبکه', 'مس', '0.52', 'ساده', 'U/FTP', 'Legrand'],
          newPath: ['کابل شبکه', 'مسی', '0.52', 'ساده', 'U/FTP', 'Legrand'],
          inUse: false,
        },
      ]),
    );
    await expect(rename('جنس هادی', 'مس', 'مسی')).rejects.toMatchObject({
      products: [{ newFullName: 'کابل شبکه مسی 0.52 U/FTP Legrand' }],
    });
    expect(product.fullName().asString()).toBe(
      'کابل شبکه مس 0.52 U/FTP Legrand',
    );
    expect(await world.folderNames()).toContain('مس 01');
    expect(world.attributes.savedEvents).toEqual([]);
  });

  it('confirmed, renames its folders and its products, codes staying', async () => {
    const { world, rename, copper, cca } = makeSut();
    const product = await copper();
    const other = await cca();

    await rename('جنس هادی', 'مس', 'مسی', Role.FactoryManager, true);

    expect(product.fullName().asString()).toBe(
      'کابل شبکه مسی 0.52 U/FTP Legrand',
    );
    expect(await world.pathOf(product)).toBe(
      'کابل شبکه › مسی › 0.52 › ساده › U/FTP › Legrand',
    );
    expect(world.products.savedEvents).toEqual([
      new ProductFullNameChanged(
        product.id.asString(),
        'کابل شبکه مس 0.52 U/FTP Legrand',
        'کابل شبکه مسی 0.52 U/FTP Legrand',
        '01/01/01/01/01/01/01',
        '01/01/01/01/01/01/01',
      ),
    ]);
    expect(other.fullName().asString()).toBe(
      'کابل شبکه CCA 0.50 U/UTP Legrand',
    );
    expect(world.folders.savedEvents).toEqual([]);
  });

  it('renames it in every family using the attribute', async () => {
    const { world, rename, copper } = makeSut();
    world.family(
      'کابل کواکسیال',
      ['جنس هادی'],
      [{ of: 'جنس هادی', values: ['مس'] }],
    );
    const network = await copper();
    const coaxial = await world.product('کابل کواکسیال', ['مس']);

    await rename('جنس هادی', 'مس', 'مسی', Role.SystemAdmin, true);

    expect(network.fullName().asString()).toContain('مسی');
    expect(coaxial.fullName().asString()).toBe('کابل کواکسیال مسی');
  });

  it('refuses a name making two products one, naming both, before the value’s own name clash', async () => {
    const { world, rename } = makeSut();
    await world.product('کابل شبکه', [
      'مس',
      '0.50',
      'ساده',
      'U/UTP',
      'Legrand',
    ]);
    await world.product('کابل شبکه', [
      'CCA',
      '0.50',
      'ساده',
      'U/UTP',
      'Legrand',
    ]);

    await expect(
      rename('جنس هادی', 'CCA', 'مس', Role.SystemAdmin, true),
    ).rejects.toEqual(
      ProductFullNamesClash.of([
        'کابل شبکه مس 0.50 U/UTP Legrand',
        'کابل شبکه CCA 0.50 U/UTP Legrand',
      ]),
    );
  });

  it('refuses another value’s name, before asking to confirm', async () => {
    const { rename, cca } = makeSut();
    await cca();

    await expect(rename('جنس هادی', 'CCA', 'مس')).rejects.toThrow(
      ProductAttributeValueNameTaken.of('مس'),
    );
  });

  describe('a product of it having an MI', () => {
    it('refuses anyone but the System Admin, confirmed or not', async () => {
      const { world, rename, copper } = makeSut();
      const product = world.inUse(await copper());

      for (const confirmed of [false, true]) {
        const refused = rename(
          'جنس هادی',
          'مس',
          'مسی',
          Role.FactoryManager,
          confirmed,
        );
        await expect(refused).rejects.toBeInstanceOf(RecordHasDependents);
        await expect(refused).rejects.toMatchObject({
          reference: { type: 'ProductAttributeValue', id: world.idOf('مس') },
          dependents: [
            {
              kind: 'product-in-use',
              count: 1,
              names: ['کابل شبکه مس 0.52 U/FTP Legrand'],
            },
            {
              kind: 'manufacturing-instruction',
              count: 1,
              names: ['MI-100'],
            },
          ],
        });
      }
      expect(product.fullName().asString()).toBe(
        'کابل شبکه مس 0.52 U/FTP Legrand',
      );
    });

    it('refuses them for what is in use before two products becoming one', async () => {
      const { world, rename, cca } = makeSut();
      world.inUse(await cca());
      await world.product('کابل شبکه', [
        'مس',
        '0.50',
        'ساده',
        'U/UTP',
        'Legrand',
      ]);

      await expect(
        rename('جنس هادی', 'CCA', 'مس', Role.FactoryManager, true),
      ).rejects.toBeInstanceOf(RecordHasDependents);
    });

    it('asks the System Admin to confirm, telling which are in use', async () => {
      const { world, rename, copper } = makeSut();
      world.inUse(await copper());

      await expect(
        rename('جنس هادی', 'مس', 'مسی', Role.SystemAdmin),
      ).rejects.toMatchObject({ products: [{ inUse: true }] });
    });

    it('carries the System Admin’s confirmed change into its related records', async () => {
      const { world, rename, copper } = makeSut();
      const product = world.inUse(await copper());

      await rename('جنس هادی', 'مس', 'مسی', Role.SystemAdmin, true);

      expect(world.propagator.propagated).toEqual([
        {
          reference: { type: 'Product', id: product.id.asString() },
          correction: { name: 'کابل شبکه مسی 0.52 U/FTP Legrand' },
        },
      ]);
    });
  });

  it('takes the structure lock exclusive before reading, and the products’ before asking what uses them', async () => {
    const { world, rename, copper } = makeSut();
    const product = await copper();

    await rename('جنس هادی', 'مس', 'مسی', Role.FactoryManager, true);

    expect(world.lock.taken).toEqual(['structure:exclusive']);
    expect(world.lockObserver.lockedWhenFirstAsked).toEqual([product.id]);
    world.lock.refuseStructure();
    await expect(rename('مارک', 'Legrand', 'X')).rejects.toThrow(
      RecordingProductTreeLock.REFUSED,
    );
  });

  it('refuses an unknown attribute or value', async () => {
    const { world, sut, rename } = makeSut();

    await expect(
      sut.execute(
        new RenameProductAttributeValueCommand(
          Identity.new(),
          world.identity('مس'),
          TreeNodeName.fromString('مسی'),
          Role.SystemAdmin,
        ),
      ),
    ).rejects.toBeInstanceOf(ProductAttributeNotFound);
    await expect(rename('مارک', 'مس', 'مسی')).rejects.toBeInstanceOf(
      EntityNotFound,
    );
  });
});
