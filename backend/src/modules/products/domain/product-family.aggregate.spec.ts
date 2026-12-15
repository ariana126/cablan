import { ProductFamilyAllowedValuesChanged } from './events/product-family-allowed-values-changed.event';
import { ProductFamilyAttributeAdded } from './events/product-family-attribute-added.event';
import { ProductFamilyAttributeRemoved } from './events/product-family-attribute-removed.event';
import { ProductFamilyDeleted } from './events/product-family-deleted.event';
import { ProductFamilyEdited } from './events/product-family-edited.event';
import { ProductFamilyRegistered } from './events/product-family-registered.event';
import { ClassificationInputInvalid } from './exceptions/classification-input-invalid.exception';
import { ProductFamily } from './product-family.aggregate';
import { ClassificationNames } from './value/classification-names';
import { TreeNodeName } from './value/tree-node-name.vo';

const name = (text: string) => TreeNodeName.fromString(text);
const names = ClassificationNames.of([
  { id: 'c', name: 'جنس هادی', values: [{ id: 'cu', name: 'مس' }] },
  { id: 's', name: 'مقطع هادی', values: [{ id: 's50', name: '0.50' }] },
  { id: 'b', name: 'مارک', values: [{ id: 'lg', name: 'Legrand' }] },
]);

/** «کابل شبکه» of «جنس هادی، مقطع هادی», «مس» allowed, its events released. */
function networkCable() {
  const sut = ProductFamily.register(
    name('کابل شبکه'),
    ['c', 's'],
    undefined,
    names,
  );
  sut.allowValues('c', null, [{ valueId: 'cu', showInName: true }], names);
  sut.releaseEvents();
  return { sut, id: sut.id.asString() };
}

describe('ProductFamily', () => {
  it('is registered with its attributes, named in tree order unless told otherwise', () => {
    const sut = ProductFamily.register(
      name('کابل کواکسیال'),
      ['c', 's', 'b'],
      undefined,
      names,
    );
    const otherwise = ProductFamily.register(
      name('کابل شبکه'),
      ['c', 's'],
      ['s', 'c'],
      names,
    );

    expect(sut.definition().nameOrder()).toEqual(['c', 's', 'b']);
    expect(otherwise.definition().nameOrder()).toEqual(['s', 'c']);
    expect(otherwise.releaseEvents()).toEqual([
      new ProductFamilyRegistered(
        otherwise.id.asString(),
        'کابل شبکه',
        ['جنس هادی', 'مقطع هادی'],
        ['مقطع هادی', 'جنس هادی'],
      ),
    ]);
  });

  it('refuses one attribute twice', () => {
    expect(() =>
      ProductFamily.register(name('کابل'), ['c', 'c'], undefined, names),
    ).toThrow(ClassificationInputInvalid);
  });

  it('records one edit for its name and orders changed together, none for no change', () => {
    const { sut, id } = networkCable();

    sut.edit({ name: name('کابل دیتا'), treeOrder: ['s', 'c'] }, names);
    sut.edit({ name: name('کابل دیتا') }, names);

    expect(sut.releaseEvents()).toEqual([
      new ProductFamilyEdited(
        id,
        {
          name: 'کابل شبکه',
          treeOrder: ['جنس هادی', 'مقطع هادی'],
          nameOrder: ['جنس هادی', 'مقطع هادی'],
        },
        {
          name: 'کابل دیتا',
          treeOrder: ['مقطع هادی', 'جنس هادی'],
          nameOrder: ['جنس هادی', 'مقطع هادی'],
        },
      ),
    ]);
  });

  it('records a branch’s own list by names, and nothing for the same list again', () => {
    const { sut, id } = networkCable();
    const half = [{ valueId: 's50', showInName: false }];

    sut.allowValues('s', ['cu'], half, names);
    sut.allowValues('s', ['cu'], half, names);
    sut.allowValues('s', ['cu'], null, names);

    expect(sut.releaseEvents()).toEqual([
      new ProductFamilyAllowedValuesChanged(
        id,
        'مقطع هادی',
        ['مس'],
        null,
        [{ name: '0.50', showInName: false }],
        [],
      ),
      new ProductFamilyAllowedValuesChanged(
        id,
        'مقطع هادی',
        ['مس'],
        [{ name: '0.50', showInName: false }],
        null,
        [],
      ),
    ]);
  });

  it('records the lists of the branches a value no longer allowed takes with it', () => {
    const { sut, id } = networkCable();
    sut.allowValues('s', ['cu'], [{ valueId: 's50', showInName: true }], names);
    sut.releaseEvents();

    sut.allowValues('c', null, [], names);

    expect(sut.releaseEvents()).toEqual([
      new ProductFamilyAllowedValuesChanged(
        id,
        'جنس هادی',
        null,
        [{ name: 'مس', showInName: true }],
        [],
        [
          {
            attributeName: 'مقطع هادی',
            branch: ['مس'],
            values: [{ name: '0.50', showInName: true }],
          },
        ],
      ),
    ]);
  });

  it('takes and loses an attribute, recording its tree order before and after', () => {
    const { sut, id } = networkCable();

    sut.addAttribute('b', 1, [{ valueId: 'lg', showInName: true }], names);
    sut.removeAttribute('b', names);

    const without = ['جنس هادی', 'مقطع هادی'];
    const withBrand = ['جنس هادی', 'مارک', 'مقطع هادی'];
    expect(sut.releaseEvents()).toEqual([
      new ProductFamilyAttributeAdded(id, 'مارک', without, withBrand),
      new ProductFamilyAttributeRemoved(id, 'مارک', withBrand, without),
    ]);
  });

  it('forgets a value removed from its attribute without an event of its own', () => {
    const { sut } = networkCable();

    sut.forgetValue('cu');

    expect(sut.definition().allowedValues().allowedIn([])).toEqual([]);
    expect(sut.releaseEvents()).toEqual([]);
  });

  it('records its attributes when deleted', () => {
    const { sut, id } = networkCable();

    sut.delete(names);

    expect(sut.releaseEvents()).toEqual([
      new ProductFamilyDeleted(id, 'کابل شبکه', ['جنس هادی', 'مقطع هادی']),
    ]);
  });
});
