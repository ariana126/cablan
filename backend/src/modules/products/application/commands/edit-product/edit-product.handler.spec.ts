import {
  ApplyToRelatedRecords,
  RecordHasDependents,
} from '@framework/application';
import { EntityNotFound, Identity, Role } from '@framework/domain';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { ProductRenamed } from '@products/domain/events/product-renamed.event';
import { ProductFullNameEmpty } from '@products/domain/exceptions/product-full-name-empty.exception';
import { ProductFullNameTaken } from '@products/domain/exceptions/product-full-name-taken.exception';
import { ProductTreeCodeTaken } from '@products/domain/exceptions/product-tree-code-taken.exception';
import { Product } from '@products/domain/product.aggregate';
import { ProductName } from '@products/domain/value/product-name.vo';
import type { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

import { EditProductCommand } from './edit-product.command';
import { EditProductHandler } from './edit-product.handler';

const COPPER = ['مس', '0.52', 'ساده', 'U/FTP', 'Legrand'];
const AUTOMATIC_NAME = 'کابل شبکه مس 0.52 U/FTP Legrand';

function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  const sut = new EditProductHandler(
    world.products,
    world.classifications,
    world.tree,
    world.lock,
    world.recordDependencies,
    world.unitOfWork,
  );
  const edit = (
    product: Pick<Product, 'id'>,
    changes: { name?: string; naming?: ProductNaming; code?: string },
    applyToRelatedRecords = ApplyToRelatedRecords.notAsked(),
  ) =>
    sut.execute(
      new EditProductCommand(
        product.id,
        {
          name:
            changes.name === undefined
              ? undefined
              : ProductName.fromString(changes.name),
          naming: changes.naming,
          code:
            changes.code === undefined
              ? undefined
              : TreeNodeCode.fromString(changes.code),
        },
        applyToRelatedRecords,
      ),
    );
  return { world, edit };
}

describe('EditProductHandler', () => {
  it('names an automatically named product by hand', async () => {
    const { world, edit } = makeSut();
    const product = await world.product('کابل شبکه', COPPER);

    await edit(product, { naming: 'manual', name: 'کابل لگراند ویژه' });

    expect(world.products.savedEvents).toEqual([
      new ProductRenamed(
        product.id.asString(),
        AUTOMATIC_NAME,
        'کابل لگراند ویژه',
        '01',
        '01',
        'automatic',
        'manual',
      ),
    ]);
  });

  it('gives a product named by hand its automatic name again', async () => {
    const { world, edit } = makeSut();
    const product = await world.product('کابل شبکه', COPPER, 'ویژه');

    await edit(product, { naming: 'automatic' });

    expect(product.fullName().asString()).toBe(AUTOMATIC_NAME);
    expect(product.fullName().naming()).toBe('automatic');
  });

  it('keeps what is not given', async () => {
    const { world, edit } = makeSut();
    const product = await world.product('کابل شبکه', COPPER, 'ویژه');

    await edit(product, { code: '07' });

    expect(product.fullName().asString()).toBe('ویژه');
    expect(product.fullCode()).toBe('01/01/01/01/01/01/07');
  });

  it('refuses a name for an automatically named product', async () => {
    const { world, edit } = makeSut();
    const product = await world.product('کابل شبکه', COPPER);

    await expect(edit(product, { name: 'ویژه' })).rejects.toMatchObject({
      field: 'name',
    });
  });

  it('refuses naming by hand without a name, or an empty one', async () => {
    const { world, edit } = makeSut();
    const automatic = await world.product('کابل شبکه', COPPER);
    const manual = await world.product('کابل شبکه', COPPER, 'ویژه');

    await expect(edit(automatic, { naming: 'manual' })).rejects.toBeInstanceOf(
      ProductFullNameEmpty,
    );
    await expect(edit(manual, { name: ' ' })).rejects.toBeInstanceOf(
      ProductFullNameEmpty,
    );
  });

  it('refuses a full name another product has', async () => {
    const { world, edit } = makeSut();
    const product = await world.product('کابل شبکه', COPPER, 'ویژه');
    world.unclassified('کابل NYY *', 'TMP-1');

    await expect(edit(product, { name: 'کابل NYY *' })).rejects.toThrow(
      ProductFullNameTaken.of('کابل NYY *'),
    );
  });

  describe('a product without a family', () => {
    it('is renamed keeping its temporary code', async () => {
      const { world, edit } = makeSut();
      const product = world.unclassified('کابل NYY', 'TMP-1');

      await edit(product, { name: 'کابل NYY جدید' });

      expect(product.fullName().asString()).toBe('کابل NYY جدید');
      expect(product.fullCode()).toBe('TMP-1');
    });

    it('cannot be named automatically', async () => {
      const { world, edit } = makeSut();
      const product = world.unclassified('کابل NYY', 'TMP-1');

      await expect(
        edit(product, { naming: 'automatic' }),
      ).rejects.toMatchObject({ field: 'naming' });
    });

    it('cannot take the code of a folder beside it', async () => {
      const { world, edit } = makeSut();
      await world.product('کابل شبکه', COPPER);
      const product = world.unclassified('کابل NYY', 'TMP-1');

      await expect(edit(product, { code: '01' })).rejects.toThrow(
        ProductTreeCodeTaken.of('01'),
      );
      await edit(product, { code: '02' });
      expect(product.fullCode()).toBe('02');
    });

    it('stored without a code, is given the smallest free one', async () => {
      const { world, edit } = makeSut();
      await world.product('کابل شبکه', COPPER);
      const product = world.unclassified('کابل NYY', null);

      await edit(product, { name: 'کابل NYY جدید' });

      expect(product.fullCode()).toBe('02');
    });
  });

  describe('a product with an MI', () => {
    it('is refused to all but a confirmed System Admin, changing nothing', async () => {
      const { world, edit } = makeSut();
      const product = world.inUse(await world.product('کابل شبکه', COPPER));

      for (const asked of [
        ApplyToRelatedRecords.notAsked(),
        ApplyToRelatedRecords.askedBy(Role.SystemAdmin, false),
        ApplyToRelatedRecords.askedBy(Role.FactoryManager, true),
      ]) {
        await expect(
          edit(product, { code: '07' }, asked),
        ).rejects.toBeInstanceOf(RecordHasDependents);
      }
      expect(product.fullCode()).toBe('01/01/01/01/01/01/01');
    });

    it('is corrected by the System Admin, in its related records too', async () => {
      const { world, edit } = makeSut();
      const product = world.inUse(await world.product('کابل شبکه', COPPER));

      await edit(
        product,
        { naming: 'manual', name: 'ویژه', code: '07' },
        ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true),
      );

      expect(world.propagator.propagated).toEqual([
        {
          reference: { type: 'Product', id: product.id.asString() },
          correction: { name: 'ویژه', code: '01/01/01/01/01/01/07' },
        },
      ]);
    });
  });

  it('shares the structure lock, then takes its folder’s, the product locked before asking what uses it', async () => {
    const { world, edit } = makeSut();
    const product = await world.product('کابل شبکه', COPPER);

    await edit(product, { code: '07' });

    expect(world.lock.taken).toEqual([
      'structure:shared',
      `parent:${product.folderId()?.asString()}`,
    ]);
    expect(world.lockObserver.lockedWhenFirstAsked).toEqual([product.id]);
    world.lock.refuseStructure();
    await expect(edit({ id: Identity.new() }, {})).rejects.toThrow(
      RecordingProductTreeLock.REFUSED,
    );
  });

  it('refuses a product that does not exist', async () => {
    const { edit } = makeSut();

    await expect(edit({ id: Identity.new() }, {})).rejects.toBeInstanceOf(
      EntityNotFound,
    );
  });
});
