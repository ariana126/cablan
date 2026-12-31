import { Identity } from '@framework/domain';
import { ProductFamilyNotFound } from '@products/application/exceptions';
import { ProductReadModels } from '@products/application/service/product-read-models';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { ProductRegistered } from '@products/domain/events/product-registered.event';
import { ClassificationInputInvalid } from '@products/domain/exceptions/classification-input-invalid.exception';
import { ProductAttributeValueMissing } from '@products/domain/exceptions/product-attribute-value-missing.exception';
import { ProductAttributeValueNotAllowed } from '@products/domain/exceptions/product-attribute-value-not-allowed.exception';
import { ProductFullNameEmpty } from '@products/domain/exceptions/product-full-name-empty.exception';
import { ProductFullNameTaken } from '@products/domain/exceptions/product-full-name-taken.exception';
import { ProductTreeParentFull } from '@products/domain/exceptions/product-tree-parent-full.exception';
import { ProductName } from '@products/domain/value/product-name.vo';
import type { ProductNaming } from '@products/domain/value/product-naming.vo';

import { RegisterProductCommand } from './register-product.command';
import { RegisterProductHandler } from './register-product.handler';

/** «شبکه» of «ساختار کابل، جنس هادی», and «کواکسیال» of «جنس هادی». */
function treeWorld() {
  const world = new ProductClassificationWorld();
  world.attribute('ساختار کابل', 'UTP', 'FTP');
  world.attribute('جنس هادی', 'مس', 'CCA');
  world.family(
    'شبکه',
    ['ساختار کابل', 'جنس هادی'],
    [
      { of: 'ساختار کابل', values: ['UTP', 'FTP'] },
      { of: 'جنس هادی', values: ['مس', 'CCA'] },
    ],
  );
  world.family(
    'کواکسیال',
    ['جنس هادی'],
    [{ of: 'جنس هادی', values: ['مس', 'CCA'] }],
  );
  return world;
}

function makeSut(world = treeWorld()) {
  const sut = new RegisterProductHandler(
    world.products,
    world.folders,
    world.classifications,
    world.tree,
    new ProductReadModels(world.classifications),
    world.lock,
    world.unitOfWork,
  );
  const register = (
    family: string,
    values: Record<string, string>,
    naming?: ProductNaming,
    name?: string,
  ) =>
    sut.execute(
      new RegisterProductCommand(
        world.familyNamed(family).id,
        Object.entries(values).map(([attribute, value]) => ({
          attributeId: world.idOf(attribute),
          valueId: world.idOf(value),
        })),
        naming,
        name === undefined ? undefined : ProductName.fromString(name),
      ),
    );
  return { world, sut, register };
}

const UTP_COPPER = { 'ساختار کابل': 'UTP', 'جنس هادی': 'مس' };

describe('RegisterProductHandler', () => {
  it('builds its folders, codes and name, answering the product', async () => {
    const { world, register } = makeSut();

    const product = await register('شبکه', UTP_COPPER);

    expect(product).toMatchObject({
      name: '',
      naming: 'automatic',
      code: '01',
      fullName: 'شبکه UTP مس',
      fullCode: '01/01/01/01',
      familyId: world.familyNamed('شبکه').id.asString(),
      familyName: 'شبکه',
      attributes: [
        {
          attributeId: world.idOf('ساختار کابل'),
          attributeName: 'ساختار کابل',
          valueId: world.idOf('UTP'),
          valueName: 'UTP',
        },
        {
          attributeId: world.idOf('جنس هادی'),
          attributeName: 'جنس هادی',
          valueId: world.idOf('مس'),
          valueName: 'مس',
        },
      ],
    });
    expect(await world.folderNames()).toEqual(['شبکه 01', 'UTP 01', 'مس 01']);
    expect(world.products.savedEvents).toEqual([
      new ProductRegistered(
        product.id,
        'شبکه UTP مس',
        '01',
        product.folderId,
        'شبکه UTP مس',
        '01/01/01/01',
      ),
    ]);
    expect(world.folders.savedEvents).toEqual([]);
  });

  it('uses the folders there are, and codes the next one after them', async () => {
    const { world, register } = makeSut();
    await register('شبکه', UTP_COPPER);

    const cca = await register('شبکه', { ...UTP_COPPER, 'جنس هادی': 'CCA' });
    const coaxial = await register('کواکسیال', { 'جنس هادی': 'مس' });

    expect(cca.fullCode).toBe('01/01/02/01');
    expect(coaxial.fullCode).toBe('02/01/01');
    expect(await world.folderNames()).toHaveLength(6);
  });

  it.each([
    [['01', '03'], '02'],
    [['02', '04'], '01'],
    [['01', '02', '03'], '04'],
  ])('given %j there, codes a new folder %s', async (codes, expected) => {
    const { world, register } = makeSut();
    const network = world.folders.seedUnder(null, 'شبکه', '01');
    for (const code of codes)
      world.folders.seedUnder(network, `پوشه ${code}`, code);

    const product = await register('شبکه', UTP_COPPER);

    expect(product.fullCode).toBe(`01/${expected}/01/01`);
  });

  it('refuses a 100th folder in one, making none', async () => {
    const { world, register } = makeSut();
    const network = world.folders.seedUnder(null, 'شبکه', '01');
    for (let number = 1; number <= 99; number++) {
      const code = String(number).padStart(2, '0');
      world.folders.seedUnder(network, `پوشه ${code}`, code);
    }

    await expect(register('شبکه', UTP_COPPER)).rejects.toThrow(
      ProductTreeParentFull.of(network.id.asString()),
    );
    expect(await world.folderNames()).toHaveLength(100);
  });

  it('puts a product named by hand where its values say, beside the automatic one', async () => {
    const { world, register } = makeSut();
    await register('شبکه', UTP_COPPER);

    const manual = await register(
      'شبکه',
      UTP_COPPER,
      'manual',
      'کابل لگراند ویژه',
    );

    expect(manual).toMatchObject({
      name: 'کابل لگراند ویژه',
      naming: 'manual',
      fullName: 'کابل لگراند ویژه',
      fullCode: '01/01/01/02',
    });
    expect(await world.folderNames()).toHaveLength(3);
  });

  it('refuses a missing or disallowed value, whatever the naming, making no folder', async () => {
    const { world, register } = makeSut();

    await expect(
      register('شبکه', { 'ساختار کابل': 'UTP' }, 'manual', 'ویژه'),
    ).rejects.toThrow(ProductAttributeValueMissing.of('جنس هادی'));
    await expect(
      register('شبکه', { ...UTP_COPPER, 'ساختار کابل': 'مس' }),
    ).rejects.toThrow(ProductAttributeValueNotAllowed.of('ساختار کابل', 'مس'));
    expect(await world.folderNames()).toEqual([]);
  });

  it('refuses a full name another product has', async () => {
    const { world, register } = makeSut();
    world.unclassified('شبکه UTP مس', 'TMP-1');

    await expect(register('شبکه', UTP_COPPER)).rejects.toThrow(
      ProductFullNameTaken.of('شبکه UTP مس'),
    );
  });

  it('refuses a taken full name before a full folder', async () => {
    const { world, register } = makeSut();
    world.unclassified('شبکه UTP مس', 'TMP-1');
    const network = world.folders.seedUnder(null, 'شبکه', '01');
    for (let number = 1; number <= 99; number++) {
      const code = String(number).padStart(2, '0');
      world.folders.seedUnder(network, `پوشه ${code}`, code);
    }

    await expect(register('شبکه', UTP_COPPER)).rejects.toBeInstanceOf(
      ProductFullNameTaken,
    );
  });

  it('refuses a manual name left out, and a name given to an automatic one', async () => {
    const { register } = makeSut();

    await expect(register('شبکه', UTP_COPPER, 'manual')).rejects.toBeInstanceOf(
      ProductFullNameEmpty,
    );
    await expect(
      register('شبکه', UTP_COPPER, 'automatic', 'ویژه'),
    ).rejects.toMatchObject({ field: 'name' });
    await expect(
      register('شبکه', UTP_COPPER, 'automatic', 'ویژه'),
    ).rejects.toBeInstanceOf(ClassificationInputInvalid);
    await expect(
      register('شبکه', UTP_COPPER, 'automatic', ' '),
    ).resolves.toMatchObject({ fullName: 'شبکه UTP مس' });
  });

  it('takes the structure lock exclusive before reading anything', async () => {
    const { world, sut, register } = makeSut();
    await register('شبکه', UTP_COPPER);
    expect(world.lock.taken).toEqual(['structure:exclusive']);

    world.lock.refuseStructure();

    await expect(
      sut.execute(new RegisterProductCommand(Identity.new(), [])),
    ).rejects.toThrow(RecordingProductTreeLock.REFUSED);
  });

  it('refuses an unknown family', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(new RegisterProductCommand(Identity.new(), [])),
    ).rejects.toBeInstanceOf(ProductFamilyNotFound);
  });
});
