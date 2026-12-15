import { Identity } from '@framework/domain';

import { ClassificationInputInvalid } from '../exceptions/classification-input-invalid.exception';
import { ProductAttributeValueMissing } from '../exceptions/product-attribute-value-missing.exception';
import { ProductAttributeValueNotAllowed } from '../exceptions/product-attribute-value-not-allowed.exception';
import { ProductFamilyStructureIncomplete } from '../exceptions/product-family-structure-incomplete.exception';
import { AllowedValue, AllowedValues } from './allowed-values.vo';
import { ClassificationNames } from './classification-names';
import { ProductClassification } from './product-classification.vo';
import { ProductFamilyDefinition } from './product-family-definition.vo';
import { TreeNodeName } from './tree-node-name.vo';

// Ids are the names with a prefix, so an id where a name belongs is seen.
const idsOf = (names: string): string[] =>
  names.split('، ').map((name) => `#${name}`);
const shown = (names: string): AllowedValue[] =>
  idsOf(names).map((valueId) => ({ valueId, showInName: true }));

const VALUES: Record<string, string> = {
  'جنس هادی': 'مس، CCA، آلومینیوم',
  'مقطع هادی': '0.40، 0.45، 0.50، 0.52، 0.60',
  'نوع کابل': 'ساده، ترکیبی',
  'ساختار کابل': 'U/UTP، U/FTP',
  مارک: 'Legrand',
  'نوع بسته بندی': 'حلقه',
};
const names = ClassificationNames.of(
  Object.entries(VALUES).map(([name, values]) => ({
    id: `#${name}`,
    name,
    values: values
      .split('، ')
      .map((value) => ({ id: `#${value}`, name: value })),
  })),
);
const TREE = idsOf('جنس هادی، مقطع هادی، نوع کابل، ساختار کابل، مارک');
const NAME_ORDER = idsOf('نوع کابل، جنس هادی، مقطع هادی، ساختار کابل، مارک');

function networkCable(): ProductFamilyDefinition {
  return ProductFamilyDefinition.of(
    TreeNodeName.fromString('کابل شبکه'),
    NAME_ORDER,
    AllowedValues.of(TREE, [
      { attributeId: '#جنس هادی', branch: null, values: shown('مس، CCA') },
      {
        attributeId: '#مقطع هادی',
        branch: ['#مس'],
        values: shown('0.40، 0.45، 0.50، 0.52'),
      },
      {
        attributeId: '#مقطع هادی',
        branch: ['#CCA'],
        values: shown('0.40، 0.50، 0.60'),
      },
      {
        attributeId: '#نوع کابل',
        branch: null,
        values: [
          { valueId: '#ساده', showInName: false },
          { valueId: '#ترکیبی', showInName: true },
        ],
      },
      {
        attributeId: '#ساختار کابل',
        branch: null,
        values: shown('U/UTP، U/FTP'),
      },
      { attributeId: '#مارک', branch: null, values: shown('Legrand') },
    ]),
  );
}

/** Values given in tree order, as many as are given. */
function product(values: string): ProductClassification {
  return ProductClassification.of(
    Identity.fromString('family'),
    idsOf(values).map((valueId, index) => ({
      attributeId: TREE[index],
      valueId,
    })),
  );
}

/** «کابل شبکه» with «نوع بسته بندی», of no values, at `position`. */
const withPacking = (position: number) =>
  networkCable().withAttribute('#نوع بسته بندی', position, [], names);

/** The branches reversing the tree order of `definition` is refused for. */
function refusalOf(definition: ProductFamilyDefinition): readonly string[] {
  try {
    definition.edited({ treeOrder: TREE.toReversed() }, names);
  } catch (error) {
    if (error instanceof ProductFamilyStructureIncomplete) {
      return error.branches;
    }
    throw error;
  }
  return [];
}

describe('ProductFamilyDefinition', () => {
  describe('the automatic name', () => {
    it.each([
      ['مس، 0.52، ساده، U/FTP، Legrand', 'کابل شبکه مس 0.52 U/FTP Legrand'],
      [
        'مس، 0.52، ترکیبی، U/FTP، Legrand',
        'کابل شبکه ترکیبی مس 0.52 U/FTP Legrand',
      ],
    ])(
      'is the family, then the values shown in their branch, in name order: %s',
      (values, fullName) => {
        expect(networkCable().automaticNameOf(product(values), names)).toBe(
          fullName,
        );
      },
    );
  });

  describe('whether a product’s values are allowed', () => {
    it('accepts a value for every attribute, each allowed in its branch', () => {
      expect(() =>
        networkCable().assertAllows(
          product('CCA، 0.60، ساده، U/FTP، Legrand'),
          names,
        ),
      ).not.toThrow();
    });

    it.each([
      [
        'مس، 0.60، ساده، U/FTP، Legrand',
        ProductAttributeValueNotAllowed.of('مقطع هادی', '0.60'),
      ],
      ['مس، 0.52، ساده، U/FTP', ProductAttributeValueMissing.of('مارک')],
      [
        'آلومینیوم، 0.52، ساده، U/FTP، Legrand',
        ProductAttributeValueNotAllowed.of('جنس هادی', 'آلومینیوم'),
      ],
      ['مس', ProductAttributeValueMissing.of('مقطع هادی')],
    ])('refuses the first at fault in tree order: %s', (values, refusal) => {
      expect(() => networkCable().assertAllows(product(values), names)).toThrow(
        refusal,
      );
    });

    it('refuses a value for an attribute the family does not have', () => {
      const withPackingToo = product('مس، 0.52، ساده، U/FTP، Legrand').with({
        attributeId: '#نوع بسته بندی',
        valueId: '#حلقه',
      });

      expect(() => networkCable().assertAllows(withPackingToo, names)).toThrow(
        ClassificationInputInvalid,
      );
    });
  });

  describe('its orders', () => {
    it('changes the one given, keeping the other', () => {
      const sut = networkCable().edited({ nameOrder: TREE }, names);

      expect(sut.nameOrder()).toEqual(TREE);
      expect(sut.treeOrder()).toEqual(TREE);
    });

    it.each([
      ['one missing', TREE.slice(1)],
      ['one twice', [...TREE.slice(1), TREE[1]]],
      ['another attribute', [...TREE.slice(1), '#نوع بسته بندی']],
    ])('refuses an order with %s', (_case, treeOrder) => {
      expect(() => networkCable().edited({ treeOrder }, names)).toThrow(
        ClassificationInputInvalid,
      );
    });
  });

  describe('a new tree order of a family with branches of its own', () => {
    const [CONDUCTOR, SIZE, ...REST] = TREE;

    it('is refused while a branch leads nowhere, naming it', () => {
      // Sizes are listed for «مس» and «CCA» only: what «آلومینیوم» allows isn't known.
      const sut = networkCable().withAllowedValues(
        CONDUCTOR,
        null,
        shown('مس، CCA، آلومینیوم'),
        names,
      );

      expect(() =>
        sut.edited({ treeOrder: [SIZE, CONDUCTOR, ...REST] }, names),
      ).toThrow(ProductFamilyStructureIncomplete.at(['آلومینیوم']));
    });

    it('names a deeper branch by its values, and at most ten', () => {
      const withoutBrands = networkCable().withAllowedValues(
        '#مارک',
        null,
        [],
        names,
      );

      expect(() =>
        networkCable()
          .withAllowedValues('#نوع کابل', ['#مس', '#0.52'], [], names)
          .edited({ treeOrder: TREE.toReversed() }, names),
      ).toThrow(ProductFamilyStructureIncomplete.at(['مس › 0.52']));
      expect(refusalOf(withoutBrands)).toHaveLength(10);
    });

    it('leaves the branches alone when only the name or the name order changes', () => {
      const sut = networkCable().withAllowedValues('#مارک', null, [], names);

      expect(() =>
        sut.edited({ treeOrder: TREE, nameOrder: TREE }, names),
      ).not.toThrow();
    });
  });

  describe('a list of allowed values', () => {
    it('is set for a branch that is allowed', () => {
      const sut = networkCable().withAllowedValues(
        '#ساختار کابل',
        ['#مس', '#0.52', '#ساده'],
        shown('U/UTP'),
        names,
      );

      expect(
        sut.firstNotAllowed(product('مس، 0.52، ساده، U/FTP، Legrand')),
      ).toBe('#U/FTP');
      expect(
        sut.firstNotAllowed(product('مس، 0.52، ترکیبی، U/FTP، Legrand')),
      ).toBeNull();
    });

    it('is refused for a branch the family does not allow', () => {
      expect(() =>
        networkCable().withAllowedValues(
          '#نوع کابل',
          ['#مس', '#0.60'],
          shown('ساده'),
          names,
        ),
      ).toThrow(ProductAttributeValueNotAllowed.of('مقطع هادی', '0.60'));
    });

    it('is refused for a branch not reaching the attribute', () => {
      expect(() =>
        networkCable().withAllowedValues(
          '#نوع کابل',
          ['#مس'],
          shown('ساده'),
          names,
        ),
      ).toThrow(ProductAttributeValueMissing.of('مقطع هادی'));
    });

    it('is refused with one value twice', () => {
      expect(() =>
        networkCable().withAllowedValues(
          '#مارک',
          null,
          shown('Legrand، Legrand'),
          names,
        ),
      ).toThrow(ClassificationInputInvalid);
    });
  });

  it('takes a new attribute last in name order, wherever it is in the tree', () => {
    const sut = networkCable().withAttribute(
      '#نوع بسته بندی',
      0,
      shown('حلقه'),
      names,
    );

    expect(sut.treeOrder()).toEqual(['#نوع بسته بندی', ...TREE]);
    expect(sut.nameOrder()).toEqual([...NAME_ORDER, '#نوع بسته بندی']);
  });

  it('refuses an attribute it already has, and a position outside the tree', () => {
    expect(() =>
      networkCable().withAttribute('#مارک', 0, shown('Legrand'), names),
    ).toThrow(ClassificationInputInvalid);
    expect(() =>
      networkCable().withAttribute('#نوع بسته بندی', 6, shown('حلقه'), names),
    ).toThrow(ClassificationInputInvalid);
  });

  describe('an attribute without values', () => {
    it('is refused before one with lists of single branches, which would be lost', () => {
      expect(() => withPacking(1)).toThrow(
        ClassificationInputInvalid.on(
          'values',
          'An attribute before one with lists of single branches needs values',
        ),
      );
    });

    it('is taken where no list of a single branch comes after it', () => {
      expect(withPacking(2).treeOrder()[2]).toBe('#نوع بسته بندی');
      expect(withPacking(5).treeOrder()[5]).toBe('#نوع بسته بندی');
    });
  });

  it('refuses to lose, or allow values for, an attribute it does not have', () => {
    const refusal = ClassificationInputInvalid.on(
      'attributeId',
      'The family does not have this attribute',
    );

    expect(() => networkCable().withoutAttribute('#نوع بسته بندی')).toThrow(
      refusal,
    );
    expect(() =>
      networkCable().withAllowedValues(
        '#نوع بسته بندی',
        null,
        shown('حلقه'),
        names,
      ),
    ).toThrow(refusal);
  });
});
