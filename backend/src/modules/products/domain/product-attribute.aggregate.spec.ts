import { EntityNotFound, Identity } from '@framework/domain';

import { ProductAttributeDeleted } from './events/product-attribute-deleted.event';
import { ProductAttributeRegistered } from './events/product-attribute-registered.event';
import { ProductAttributeRenamed } from './events/product-attribute-renamed.event';
import { ProductAttributeValueAdded } from './events/product-attribute-value-added.event';
import { ProductAttributeValueRemoved } from './events/product-attribute-value-removed.event';
import { ProductAttributeValueRenamed } from './events/product-attribute-value-renamed.event';
import { ProductAttributeValueNameTaken } from './exceptions/product-attribute-value-name-taken.exception';
import { ProductAttribute } from './product-attribute.aggregate';
import { TreeNodeName } from './value/tree-node-name.vo';

const name = (text: string) => TreeNodeName.fromString(text);

/** «مقطع هادی» with «0.50» and «0.52», its events released. */
function conductorSize() {
  const sut = ProductAttribute.register(name('مقطع هادی'));
  const half = Identity.new();
  const halfPlus = Identity.new();
  sut.addValue(half, name('0.50'));
  sut.addValue(halfPlus, name('0.52'));
  sut.releaseEvents();
  return { sut, half, halfPlus, id: sut.id.asString() };
}

describe('ProductAttribute', () => {
  it('is registered without values', () => {
    const sut = ProductAttribute.register(name('مقطع هادی'));

    expect(sut.asNamed()).toEqual({
      id: sut.id.asString(),
      name: 'مقطع هادی',
      values: [],
    });
    expect(sut.releaseEvents()).toEqual([
      new ProductAttributeRegistered(sut.id.asString(), 'مقطع هادی'),
    ]);
  });

  it('is renamed, the same name being no change', () => {
    const { sut, id } = conductorSize();

    sut.rename(name('مقطع'));
    sut.rename(name('مقطع'));

    expect(sut.releaseEvents()).toEqual([
      new ProductAttributeRenamed(id, 'مقطع هادی', 'مقطع'),
    ]);
  });

  it('takes a value, its Persian digits read as English ones', () => {
    const { sut, id } = conductorSize();
    const value = Identity.new();

    sut.addValue(value, name('۰.۴۲'));

    expect(sut.asNamed().values.at(-1)).toEqual({
      id: value.asString(),
      name: '0.42',
    });
    expect(sut.releaseEvents()).toEqual([
      new ProductAttributeValueAdded(id, 'مقطع هادی', '0.42'),
    ]);
  });

  it('refuses two values of one name, added or renamed, changing nothing', () => {
    const { sut, halfPlus } = conductorSize();

    expect(() => sut.addValue(Identity.new(), name('0.50'))).toThrow(
      ProductAttributeValueNameTaken.of('0.50'),
    );
    expect(() => sut.renameValue(halfPlus, name('0.50'))).toThrow(
      ProductAttributeValueNameTaken.of('0.50'),
    );
    expect(sut.asNamed().values.map((value) => value.name)).toEqual([
      '0.50',
      '0.52',
    ]);
    expect(sut.releaseEvents()).toEqual([]);
  });

  it('renames a value, keeping its id; its own name is no change', () => {
    const { sut, id, half } = conductorSize();

    sut.renameValue(half, name('0.5'));
    sut.renameValue(half, name('0.5'));

    expect(sut.asNamed().values[0]).toEqual({
      id: half.asString(),
      name: '0.5',
    });
    expect(sut.releaseEvents()).toEqual([
      new ProductAttributeValueRenamed(id, 'مقطع هادی', '0.50', '0.5'),
    ]);
  });

  it('removes a value', () => {
    const { sut, id, half } = conductorSize();

    sut.removeValue(half);

    expect(sut.asNamed().values.map((value) => value.name)).toEqual(['0.52']);
    expect(sut.releaseEvents()).toEqual([
      new ProductAttributeValueRemoved(id, 'مقطع هادی', '0.50'),
    ]);
  });

  it('refuses a value it does not have', () => {
    const { sut } = conductorSize();
    const unknown = Identity.new();

    expect(() => sut.removeValue(unknown)).toThrow(EntityNotFound);
    expect(() => sut.renameValue(unknown, name('1'))).toThrow(EntityNotFound);
  });

  it('records its values when deleted', () => {
    const { sut, id } = conductorSize();

    sut.delete();

    expect(sut.releaseEvents()).toEqual([
      new ProductAttributeDeleted(id, 'مقطع هادی', ['0.50', '0.52']),
    ]);
  });
});
