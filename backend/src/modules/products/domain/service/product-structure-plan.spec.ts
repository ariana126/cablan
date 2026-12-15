import { Identity } from '@framework/domain';

import { ProductFullNamesClash } from '../exceptions/product-full-names-clash.exception';
import { ProductTreeParentFull } from '../exceptions/product-tree-parent-full.exception';
import { Product } from '../product.aggregate';
import { ProductFolder } from '../product-folder.aggregate';
import { AllowedValue, AllowedValues } from '../value/allowed-values.vo';
import { ClassificationNames } from '../value/classification-names';
import { ProductClassification } from '../value/product-classification.vo';
import { ProductFamilyDefinition } from '../value/product-family-definition.vo';
import { ProductFullName } from '../value/product-full-name.vo';
import { ProductName } from '../value/product-name.vo';
import { TreeNodeCode } from '../value/tree-node-code.vo';
import { TreeNodeName } from '../value/tree-node-name.vo';
import { TreePath } from '../value/tree-path.vo';
import { FamilyChange, ProductStructurePlan } from './product-structure-plan';

const CONDUCTOR = '#جنس';
const SIZE = '#مقطع';
const PACKING = '#بسته بندی';
const familyId = Identity.new();

const shown = (...values: string[]): AllowedValue[] =>
  values.map((value) => ({ valueId: `#${value}`, showInName: true }));
const hidden = (...values: string[]): AllowedValue[] =>
  values.map((value) => ({ valueId: `#${value}`, showInName: false }));

/** Every value is called by its id, less the «#». */
const names = ClassificationNames.of([
  {
    id: CONDUCTOR,
    name: 'جنس',
    values: ['مس', 'CCA'].map((name) => ({ id: `#${name}`, name })),
  },
  {
    id: SIZE,
    name: 'مقطع',
    values: Array.from({ length: 200 }, (_, index) => ({
      id: `#${index}`,
      name: String(index),
    })),
  },
  { id: PACKING, name: 'بسته بندی', values: [{ id: '#حلقه', name: 'حلقه' }] },
]);

function cable(sizes = shown('50', '52', '60')): ProductFamilyDefinition {
  return ProductFamilyDefinition.of(
    TreeNodeName.fromString('شبکه'),
    [CONDUCTOR, SIZE],
    AllowedValues.of(
      [CONDUCTOR, SIZE],
      [
        { attributeId: CONDUCTOR, branch: null, values: shown('مس', 'CCA') },
        { attributeId: SIZE, branch: null, values: sizes },
      ],
    ),
  );
}

/**
 * The tree of a «شبکه» family coded 04, its folders and products coded in the
 * order the products are given: «conductor size», or «conductor size = name»
 * for one named by hand.
 */
function tree(...given: string[]) {
  const network = folder(null, 'شبکه', '04');
  const folders = [network];
  const products = given.map((text) => {
    const [values] = text.split(' = ');
    const typed = text.split(' = ', 2).at(1);
    const [conductor, size] = values.split(' ');
    const first = under(network, conductor);
    const leaf = under(first, size);
    const path = TreePath.of(
      [network, first, leaf].map((each) => each.asSegment()),
    );
    const product = Product.register(
      ProductClassification.of(familyId, [
        { attributeId: CONDUCTOR, valueId: `#${conductor}` },
        { attributeId: SIZE, valueId: `#${size}` },
      ]),
      typed === undefined
        ? ProductFullName.automatic(`شبکه ${values}`)
        : ProductFullName.manual(ProductName.fromString(typed)),
      TreeNodeCode.fromStored('01'),
      path,
    );
    product.releaseEvents();
    return product;
  });
  return { folders, products };

  function under(parent: ProductFolder, name: string): ProductFolder {
    const siblings = folders.filter((each) =>
      each.parentId()?.equals(parent.id),
    );
    const found = siblings.find((each) => each.name().asString() === name);
    const made =
      found ??
      folder(parent.id, name, String(siblings.length + 1).padStart(2, '0'));
    if (found === undefined) {
      folders.push(made);
    }
    return made;
  }
}

function folder(
  parentId: Identity | null,
  name: string,
  code: string,
): ProductFolder {
  return ProductFolder.make(
    parentId,
    TreeNodeName.fromString(name),
    TreeNodeCode.fromStored(code),
  );
}

function plan(
  { folders, products }: ReturnType<typeof tree>,
  change: Partial<FamilyChange>,
): ProductStructurePlan {
  return ProductStructurePlan.of(
    [{ before: cable(), after: cable(), names, products, ...change }],
    folders,
  );
}

const folderNames = (folders: readonly ProductFolder[]) =>
  folders.map((each) => each.name().asString());

describe('ProductStructurePlan', () => {
  it('changes nothing for a change no product is named or placed by', () => {
    const sut = plan(tree('مس 52'), {
      after: cable(shown('50', '52', '60', '61')),
    });

    expect(sut.affected()).toEqual([]);
    expect(sut.placements()).toEqual([]);
    expect(sut.removedFolders()).toEqual([]);
  });

  it('carries a value’s new name into its folders and products, codes staying', () => {
    const world = tree('مس 52', 'CCA 50', 'مس 60 = ویژه');

    const sut = plan(world, { names: names.withValueNamed('#مس', 'مسی') });

    expect(
      sut.affected().map(({ fullName, fullCode, path, previousPath }) => ({
        fullName,
        fullCode,
        path,
        previousPath,
      })),
    ).toEqual([
      {
        fullName: 'شبکه مسی 52',
        fullCode: '04/01/01/01',
        path: ['شبکه', 'مسی', '52'],
        previousPath: ['شبکه', 'مس', '52'],
      },
      {
        fullName: 'ویژه',
        fullCode: '04/01/02/01',
        path: ['شبکه', 'مسی', '60'],
        previousPath: ['شبکه', 'مس', '60'],
      },
    ]);
    expect(
      sut
        .renamedFolders()
        .map(({ folder: each, name }) => [
          each.name().asString(),
          name.asString(),
        ]),
    ).toEqual([['مس', 'مسی']]);
    expect(sut.createdFolders()).toEqual([]);
    expect(sut.removedFolders()).toEqual([]);
  });

  it('changes names only when a value is hidden in them', () => {
    const sut = plan(tree('مس 52'), {
      after: cable([...shown('50'), ...hidden('52')]),
    });

    expect(sut.affected()).toMatchObject([
      { fullName: 'شبکه مس', fullCode: '04/01/01/01' },
    ]);
    expect(sut.createdFolders()).toEqual([]);
  });

  describe('a new tree order', () => {
    const swapped = cable().edited({ treeOrder: [SIZE, CONDUCTOR] }, names);

    it('builds every folder below the family anew, names and product codes staying', () => {
      const world = tree('مس 52', 'CCA 50', 'CCA 52');

      const sut = plan(world, { after: swapped });

      expect(
        sut
          .affected()
          .map(({ fullName, fullCode, path }) => [
            fullName,
            fullCode,
            path.join(' › '),
          ]),
      ).toEqual([
        ['شبکه مس 52', '04/01/01/01', 'شبکه › 52 › مس'],
        ['شبکه CCA 50', '04/02/01/01', 'شبکه › 50 › CCA'],
        ['شبکه CCA 52', '04/01/02/01', 'شبکه › 52 › CCA'],
      ]);
      expect(folderNames(sut.createdFolders())).toEqual([
        '52',
        'مس',
        '50',
        'CCA',
        'CCA',
      ]);
      expect(sut.removedFolders()).toHaveLength(5);
      // Each before its parent: a folder is removed only once it is empty.
      const removed = sut.removedFolders().map((each) => each.id.asString());
      for (const each of sut.removedFolders()) {
        const parentAt = removed.indexOf(each.parentId()?.asString() ?? '');
        expect(
          parentAt === -1 || parentAt > removed.indexOf(each.id.asString()),
        ).toBe(true);
      }
    });

    it('gives a folder the codes the removed ones leave', () => {
      const world = tree('مس 52');

      const sut = plan(world, { after: swapped });

      expect(sut.affected()[0].fullCode).toBe('04/01/01/01');
    });

    // Review focus 2.
    it('is refused, with no code for the product left out, when a folder would hold over 99', () => {
      const sizes = Array.from({ length: 100 }, (_, index) => String(index));
      // 60 sizes under مس and 40 under CCA: both fit, together they don't.
      const world = tree(
        ...sizes.map((size, index) => `${index < 60 ? 'مس' : 'CCA'} ${size}`),
      );
      const before = cable(shown(...sizes));

      const sut = plan(world, {
        before,
        after: before.edited({ treeOrder: [SIZE, CONDUCTOR] }, names),
      });

      expect(() => sut.assertFits()).toThrow(
        ProductTreeParentFull.of(world.folders[0].id.asString()),
      );
      expect(sut.affected()).toHaveLength(100);
      expect(sut.affected()[98].fullCode).toBe('04/99/01/01');
      expect(sut.affected()[99].fullCode).toBeNull();
    });
  });

  it('puts products in a folder of the value they are given for an added attribute', () => {
    const world = tree('مس 52', 'CCA 50');

    const sut = plan(world, {
      after: cable().withAttribute(PACKING, 1, hidden('حلقه'), names),
      added: {
        attributeId: PACKING,
        valueByProduct: new Map(
          world.products.map((each) => [each.id.asString(), '#حلقه']),
        ),
      },
    });

    expect(
      sut
        .affected()
        .map(({ fullName, fullCode, path }) => [
          fullName,
          fullCode,
          path.join(' › '),
        ]),
    ).toEqual([
      ['شبکه مس 52', '04/01/01/01/01', 'شبکه › مس › حلقه › 52'],
      ['شبکه CCA 50', '04/02/01/01/01', 'شبکه › CCA › حلقه › 50'],
    ]);
    // «مس» and «CCA» come before it, so they stay.
    expect(folderNames(sut.createdFolders())).toEqual([
      'حلقه',
      '52',
      'حلقه',
      '50',
    ]);
    const removed = folderNames(sut.removedFolders());
    expect(removed).toHaveLength(2);
    expect(new Set(removed)).toEqual(new Set(['50', '52']));
  });

  describe('full names', () => {
    it('are refused when two products would share one, naming both as they are', () => {
      const sut = plan(tree('مس 52', 'CCA 52', 'CCA 50'), {
        names: names.withValueNamed('#CCA', 'مس'),
      });

      expect(() => sut.assertFullNamesFree([])).toThrow(
        ProductFullNamesClash.of(['شبکه مس 52', 'شبکه CCA 52']),
      );
    });

    it('are refused when a product elsewhere has one', () => {
      const [other] = tree('مس 60 = شبکه مسی 52').products;
      const sut = plan(tree('مس 52'), {
        names: names.withValueNamed('#مس', 'مسی'),
      });

      expect(sut.newFullNames()).toEqual(['شبکه مسی 52']);
      expect(() => sut.assertFullNamesFree([other])).toThrow(
        ProductFullNamesClash.of(['شبکه مس 52', 'شبکه مسی 52']),
      );
    });

    it('may be taken from a product leaving it in the same change', () => {
      const world = tree('مس 52', 'CCA 52');
      const sut = plan(world, {
        names: names.withValueNamed('#CCA', 'مس').withValueNamed('#مس', 'مسی'),
      });

      expect(() => sut.assertFullNamesFree([world.products[0]])).not.toThrow();
    });
  });
});
