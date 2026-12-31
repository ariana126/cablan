import {
  ApplyToRelatedRecords,
  RecordHasDependents,
} from '@framework/application';
import { EntityNotFound, Identity, Role } from '@framework/domain';
import {
  ProductAlreadyClassified,
  ProductFamilyNotFound,
} from '@products/application/exceptions';
import { ProductReadModels } from '@products/application/service/product-read-models';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { ProductClassified } from '@products/domain/events/product-classified.event';
import { ProductAttributeValueMissing } from '@products/domain/exceptions/product-attribute-value-missing.exception';
import { ProductAttributeValueNotAllowed } from '@products/domain/exceptions/product-attribute-value-not-allowed.exception';
import { ProductFullNameTaken } from '@products/domain/exceptions/product-full-name-taken.exception';
import { Product } from '@products/domain/product.aggregate';
import { ProductName } from '@products/domain/value/product-name.vo';
import type { ProductNaming } from '@products/domain/value/product-naming.vo';

import { ClassifyProductCommand } from './classify-product.command';
import { ClassifyProductHandler } from './classify-product.handler';

const STARRED_NAME = 'کابل شبکه مس 0.52 UTP LEGRAND *';
const AUTOMATIC_NAME = 'کابل شبکه مس 0.52 U/UTP Legrand';
const VALUES = {
  'جنس هادی': 'مس',
  'مقطع هادی': '0.52',
  'نوع کابل': 'ساده',
  'ساختار کابل': 'U/UTP',
  مارک: 'Legrand',
};

interface Choice {
  readonly values?: Record<string, string>;
  readonly naming?: ProductNaming;
  readonly name?: string;
}

function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  const sut = new ClassifyProductHandler(
    world.products,
    world.folders,
    world.classifications,
    world.tree,
    new ProductReadModels(world.classifications),
    world.lock,
    world.recordDependencies,
    world.unitOfWork,
  );
  const classify = (
    product: Pick<Product, 'id'>,
    { values = VALUES, naming, name }: Choice = {},
    applyToRelatedRecords = ApplyToRelatedRecords.notAsked(),
  ) =>
    sut.execute(
      new ClassifyProductCommand(
        product.id,
        world.familyNamed('کابل شبکه').id,
        Object.entries(values).map(([attribute, value]) => ({
          attributeId: world.idOf(attribute),
          valueId: world.idOf(value),
        })),
        naming,
        name === undefined ? undefined : ProductName.fromString(name),
        applyToRelatedRecords,
      ),
    );
  const starred = () => world.unclassified(STARRED_NAME, 'TMP-254');
  /** Nothing of `product` changed, nothing was saved and no folder made. */
  const expectUntouched = async (product: Product) => {
    expect(product.classification()).toBeNull();
    expect(product.fullName().asString()).toBe(STARRED_NAME);
    expect(product.fullCode()).toBe('TMP-254');
    expect(world.products.saved).toEqual([]);
    expect(await world.folderNames()).toEqual([]);
    expect(world.propagator.propagated).toEqual([]);
  };
  return { world, sut, classify, starred, expectUntouched };
}

describe('ClassifyProductHandler', () => {
  it('classifies a starred product without an MI, keeping its id', async () => {
    const { world, classify, starred } = makeSut();
    const product = starred();

    const answered = await classify(product);

    expect(await world.pathOf(product)).toBe(
      'کابل شبکه › مس › 0.52 › ساده › U/UTP › Legrand',
    );
    expect(answered).toMatchObject({
      id: product.id.asString(),
      name: '',
      naming: 'automatic',
      fullName: AUTOMATIC_NAME,
      code: '01',
      fullCode: '01/01/01/01/01/01/01',
      familyName: 'کابل شبکه',
    });
    expect(await world.products.list()).toEqual([product]);
    expect(world.products.savedEvents).toEqual([
      new ProductClassified(
        product.id.asString(),
        STARRED_NAME,
        AUTOMATIC_NAME,
        'TMP-254',
        '01',
        'TMP-254',
        '01/01/01/01/01/01/01',
        product.folderId()?.asString() ?? null,
        'manual',
        'automatic',
      ),
    ]);
  });

  it('puts it beside the products already in its folder, with the next free code', async () => {
    const { world, classify, starred } = makeSut();
    await world.product('کابل شبکه', Object.values(VALUES), 'ویژه');
    const folders = await world.folderNames();

    const answered = await classify(starred());

    expect(answered.fullCode).toBe('01/01/01/01/01/01/02');
    expect(await world.folderNames()).toEqual(folders);
  });

  it('keeps a manual name, its own old name without the star allowed', async () => {
    const { classify, starred } = makeSut();

    const answered = await classify(starred(), {
      naming: 'manual',
      name: 'کابل شبکه مس 0.52 UTP LEGRAND',
    });

    expect(answered).toMatchObject({
      naming: 'manual',
      fullName: 'کابل شبکه مس 0.52 UTP LEGRAND',
    });
  });

  it('does not take the name it already has for another product’s', async () => {
    const { world, classify } = makeSut();
    const product = world.unclassified(AUTOMATIC_NAME, 'TMP-254');

    await expect(classify(product)).resolves.toMatchObject({
      fullName: AUTOMATIC_NAME,
    });
  });

  it('refuses a classified product with ProductAlreadyClassified, changing nothing', async () => {
    const { world, classify } = makeSut();
    const product = await world.product('کابل شبکه', [
      'CCA',
      '0.40',
      'ساده',
      'U/FTP',
      'Legrand',
    ]);
    const path = await world.pathOf(product);
    const folders = await world.folderNames();

    await expect(classify(product)).rejects.toThrow(
      ProductAlreadyClassified.of(product.id.asString()),
    );

    expect(await world.pathOf(product)).toBe(path);
    expect(await world.folderNames()).toEqual(folders);
    expect(world.products.saved).toEqual([]);
  });

  it('refuses a disallowed value as registration does', async () => {
    const { classify, starred, expectUntouched } = makeSut();
    const product = starred();

    await expect(
      classify(product, { values: { ...VALUES, 'مقطع هادی': '0.60' } }),
    ).rejects.toThrow(ProductAttributeValueNotAllowed.of('مقطع هادی', '0.60'));

    await expectUntouched(product);
  });

  it('refuses a missing attribute', async () => {
    const { classify, starred, expectUntouched } = makeSut();
    const product = starred();
    const values = {
      'جنس هادی': 'مس',
      'مقطع هادی': '0.52',
      'نوع کابل': 'ساده',
      'ساختار کابل': 'U/UTP',
    };

    await expect(classify(product, { values })).rejects.toThrow(
      ProductAttributeValueMissing.of('مارک'),
    );

    await expectUntouched(product);
  });

  it('refuses a full name another product has with ProductFullNameTaken, making no folder', async () => {
    const { world, classify, starred, expectUntouched } = makeSut();
    const product = starred();
    world.unclassified(AUTOMATIC_NAME, 'TMP-1');

    await expect(
      classify(
        product,
        {},
        ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true),
      ),
    ).rejects.toThrow(ProductFullNameTaken.of(AUTOMATIC_NAME));

    await expectUntouched(product);
  });

  describe('a product an MI references', () => {
    it.each([
      ['nobody asked', ApplyToRelatedRecords.notAsked()],
      [
        'the System Admin did not confirm',
        ApplyToRelatedRecords.askedBy(Role.SystemAdmin, false),
      ],
      [
        'Management asked',
        ApplyToRelatedRecords.askedBy(Role.Management, true),
      ],
      [
        'the Factory Manager asked',
        ApplyToRelatedRecords.askedBy(Role.FactoryManager, true),
      ],
    ])('is refused when %s, making no folder', async (_who, asked) => {
      const { world, classify, starred, expectUntouched } = makeSut();
      const product = world.inUse(starred());

      await expect(classify(product, {}, asked)).rejects.toBeInstanceOf(
        RecordHasDependents,
      );

      await expectUntouched(product);
    });

    it('is classified with the System Admin’s applyToRelatedRecords, its new name and code carried into the copies', async () => {
      const { world, classify, starred } = makeSut();
      const product = world.inUse(starred());

      await classify(
        product,
        {},
        ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true),
      );

      expect(world.propagator.previousFields).toEqual([
        { name: STARRED_NAME, code: 'TMP-254' },
      ]);
      expect(world.propagator.propagated).toEqual([
        {
          reference: { type: 'Product', id: product.id.asString() },
          correction: { name: AUTOMATIC_NAME, code: '01/01/01/01/01/01/01' },
        },
      ]);
    });
  });

  it('takes the structure lock exclusive before reading, and locks the product before asking what uses it', async () => {
    const { world, classify, starred } = makeSut();
    const product = starred();

    await classify(product);

    expect(world.lock.taken).toEqual(['structure:exclusive']);
    expect(world.lockObserver.lockedWhenFirstAsked).toEqual([product.id]);
    world.lock.refuseStructure();
    await expect(classify({ id: Identity.new() })).rejects.toThrow(
      RecordingProductTreeLock.REFUSED,
    );
  });

  it('refuses a product or a family that does not exist', async () => {
    const { sut, classify, starred } = makeSut();

    await expect(classify({ id: Identity.new() })).rejects.toBeInstanceOf(
      EntityNotFound,
    );
    await expect(
      sut.execute(new ClassifyProductCommand(starred().id, Identity.new(), [])),
    ).rejects.toBeInstanceOf(ProductFamilyNotFound);
  });
});
