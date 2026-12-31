import { Identity } from '@framework/domain';

import { ProductClassified } from './events/product-classified.event';
import { ProductDeleted } from './events/product-deleted.event';
import { ProductFullNameChanged } from './events/product-full-name-changed.event';
import { ProductRegistered } from './events/product-registered.event';
import { ProductRenamed } from './events/product-renamed.event';
import { TemporaryProductRegistered } from './events/temporary-product-registered.event';
import { Product } from './product.aggregate';
import { ProductClassification } from './value/product-classification.vo';
import { ProductFullName } from './value/product-full-name.vo';
import { ProductName } from './value/product-name.vo';
import { TemporaryProductName } from './value/temporary-product-name.vo';
import { TreeNodeCode } from './value/tree-node-code.vo';
import { TreePath } from './value/tree-path.vo';

const code = (text: string) => TreeNodeCode.fromStored(text);
const automatic = (text: string) => ProductFullName.automatic(text);
const manual = (text: string) =>
  ProductFullName.manual(ProductName.fromString(text));

const network = { id: Identity.new().asString(), name: 'شبکه', code: '02' };
const copper = { id: Identity.new().asString(), name: 'مس', code: '03' };
const folder = TreePath.of([network, copper]);
const classification = ProductClassification.of(Identity.new(), [
  { attributeId: 'c', valueId: 'cu' },
]);

/** A product in «شبکه › مس», coded 07, its events released. */
function product(fullName = automatic('شبکه مس')): Product {
  const sut = Product.register(classification, fullName, code('07'), folder);
  sut.releaseEvents();
  return sut;
}

/** «کابل مس *», without a family, coded TMP-254, its events released. */
function temporary(): Product {
  const sut = Product.registerTemporary(
    TemporaryProductName.fromString('کابل مس'),
    code('TMP-254'),
  );
  sut.releaseEvents();
  return sut;
}

describe('Product', () => {
  it('is registered in its folder, its full code the path’s', () => {
    const sut = Product.register(
      classification,
      automatic('شبکه مس'),
      code('07'),
      folder,
    );

    expect(sut.fullCode()).toBe('02/03/07');
    expect(sut.folderId()?.asString()).toBe(copper.id);
    expect(sut.releaseEvents()).toEqual([
      new ProductRegistered(
        sut.id.asString(),
        'شبکه مس',
        '07',
        copper.id,
        'شبکه مس',
        '02/03/07',
      ),
    ]);
  });

  it('is registered by its name alone, at the root and without a family', () => {
    const sut = Product.registerTemporary(
      TemporaryProductName.fromString('کابل NYY'),
      code('TMP-3'),
    );

    expect(sut.classification()).toBeNull();
    expect(sut.folderId()).toBeNull();
    expect(sut.fullName().naming()).toBe('manual');
    expect(sut.fullCode()).toBe('TMP-3');
    expect(sut.releaseEvents()).toEqual([
      new TemporaryProductRegistered(
        sut.id.asString(),
        'کابل NYY *',
        'TMP-3',
        null,
        'کابل NYY *',
        'TMP-3',
      ),
    ]);
  });

  it('reads the name typed only when it is named by hand', () => {
    expect(product().fullName().typedName()).toBe('');
    expect(product(manual('کابل ویژه')).fullName().typedName()).toBe(
      'کابل ویژه',
    );
  });

  describe('edited', () => {
    it('takes another name, naming and code, recorded together', () => {
      const sut = product();

      sut.edit(manual('کابل لگراند ویژه'), code('05'), folder);

      expect(sut.fullName().asString()).toBe('کابل لگراند ویژه');
      expect(sut.fullCode()).toBe('02/03/05');
      expect(sut.releaseEvents()).toEqual([
        new ProductRenamed(
          sut.id.asString(),
          'شبکه مس',
          'کابل لگراند ویژه',
          '07',
          '05',
          'automatic',
          'manual',
        ),
      ]);
    });

    it('as it is, records nothing', () => {
      const sut = product();

      sut.edit(automatic('شبکه مس'), code('07'), folder);

      expect(sut.releaseEvents()).toEqual([]);
    });

    it('never moves: the path of another folder is refused', () => {
      expect(() =>
        product().edit(automatic('شبکه مس'), code('07'), TreePath.root()),
      ).toThrow();
    });
  });

  describe('following the classification', () => {
    const renamed = TreePath.of([network, { ...copper, name: 'مسی' }]);
    const elsewhere = TreePath.of([
      network,
      { id: Identity.new().asString(), name: 'مس', code: '09' },
    ]);

    it('takes its new automatic name', () => {
      const sut = product();

      sut.follow(renamed, 'شبکه مسی');

      expect(sut.fullName()).toEqual(automatic('شبکه مسی'));
      expect(sut.releaseEvents()).toEqual([
        new ProductFullNameChanged(
          sut.id.asString(),
          'شبکه مس',
          'شبکه مسی',
          '02/03/07',
          '02/03/07',
        ),
      ]);
    });

    it('keeps its own code in another folder, only the full code following', () => {
      const sut = product();

      sut.follow(elsewhere, 'شبکه مس');

      expect(sut.code()?.asString()).toBe('07');
      expect(sut.fullCode()).toBe('02/09/07');
      expect(sut.folderId()).toEqual(elsewhere.folderId());
    });

    it('keeps the name typed by hand', () => {
      const sut = product(manual('کابل لگراند ویژه'));

      sut.follow(renamed, 'شبکه مسی');

      expect(sut.fullName().asString()).toBe('کابل لگراند ویژه');
      expect(sut.releaseEvents()).toEqual([]);
    });
  });

  it('takes a value for an attribute its family added', () => {
    const sut = product();

    sut.classifyBy({ attributeId: 'p', valueId: 'ring' });

    expect(sut.classification()?.valueOf('p')).toBe('ring');
    expect(sut.classification()?.valueOf('c')).toBe('cu');
  });

  it('carried over, has no family and cannot be classified further', () => {
    const sut = Product.fromPersistence(
      Identity.new(),
      ProductFullName.fromStored('کابل NYY *', 'manual'),
      code('TMP-1'),
      { folderId: null, fullCode: 'TMP-1' },
      null,
    );

    expect(sut.classification()).toBeNull();
    expect(() => sut.classifyBy({ attributeId: 'p', valueId: 'x' })).toThrow();
    expect(sut.releaseEvents()).toEqual([]);
  });

  describe('without a family, classified', () => {
    it('takes its classification, full name, code and folder, keeping its id', () => {
      const sut = temporary();
      const { id } = sut;

      sut.classify(classification, automatic('شبکه مس'), code('07'), folder);

      expect(sut.id).toEqual(id);
      expect(sut.classification()).toEqual(classification);
      expect(sut.fullName()).toEqual(automatic('شبکه مس'));
      expect(sut.code()?.asString()).toBe('07');
      expect(sut.folderId()?.asString()).toBe(copper.id);
      expect(sut.fullCode()).toBe('02/03/07');
    });

    it('records its old and new names and codes', () => {
      const sut = temporary();

      sut.classify(classification, automatic('شبکه مس'), code('07'), folder);

      expect(sut.releaseEvents()).toEqual([
        new ProductClassified(
          sut.id.asString(),
          'کابل مس *',
          'شبکه مس',
          'TMP-254',
          '07',
          'TMP-254',
          '02/03/07',
          copper.id,
          'manual',
          'automatic',
        ),
      ]);
    });

    it('stored without a code, records an empty previous one', () => {
      const sut = Product.fromPersistence(
        Identity.new(),
        ProductFullName.fromStored('کابل مس', 'manual'),
        null,
        { folderId: null, fullCode: null },
        null,
      );

      sut.classify(classification, automatic('شبکه مس'), code('07'), folder);

      expect(sut.releaseEvents()).toMatchObject([
        { previousCode: '', previousFullCode: '' },
      ]);
    });

    it('is refused for a product that has a family', () => {
      const sut = product();

      expect(() =>
        sut.classify(classification, automatic('شبکه'), code('08'), folder),
      ).toThrow('already has a family');
      expect(sut.fullCode()).toBe('02/03/07');
    });
  });

  it('records its name and place when deleted', () => {
    const sut = product();

    sut.delete();

    expect(sut.releaseEvents()).toEqual([
      new ProductDeleted(
        sut.id.asString(),
        'شبکه مس',
        '07',
        'شبکه مس',
        '02/03/07',
      ),
    ]);
  });
});
