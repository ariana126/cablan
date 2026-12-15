import { ProductFamilyStructureTooLarge } from '../exceptions/product-family-structure-too-large.exception';
import {
  AllowedValue,
  AllowedValueList,
  AllowedValues,
} from './allowed-values.vo';

const CONDUCTOR = 'جنس هادی';
const SIZE = 'مقطع هادی';
const TYPE = 'نوع کابل';
const SHIELD = 'ساختار کابل';
const BRAND = 'مارک';
const PACKING = 'نوع بسته بندی';

const shown = (...valueIds: string[]): AllowedValue[] =>
  valueIds.map((valueId) => ({ valueId, showInName: true }));
const hidden = (...valueIds: string[]): AllowedValue[] =>
  valueIds.map((valueId) => ({ valueId, showInName: false }));
const many = (prefix: string, count: number): AllowedValue[] =>
  shown(...Array.from({ length: count }, (_, i) => `${prefix}${i}`));
const list = (
  attributeId: string,
  branch: string[] | null,
  values: AllowedValue[],
): AllowedValueList => ({ attributeId, branch, values });

const TYPES = [...hidden('ساده'), ...shown('ترکیبی')];
const ORDER = [CONDUCTOR, SIZE, TYPE, SHIELD, BRAND];

/** «کابل شبکه» as the approved examples define it; ids read as names. */
function networkCable(...more: AllowedValueList[]): AllowedValues {
  return AllowedValues.of(ORDER, [
    list(CONDUCTOR, null, shown('مس', 'CCA')),
    list(SIZE, ['مس'], shown('0.40', '0.45', '0.50', '0.52')),
    list(SIZE, ['CCA'], shown('0.40', '0.50', '0.60')),
    list(TYPE, null, TYPES),
    list(SHIELD, null, shown('U/UTP', 'U/FTP')),
    list(BRAND, null, shown('Legrand')),
    ...more,
  ]);
}

const alphabetically = (a: string, b: string) => a.localeCompare(b);

/** Every way down the tree, each as its values whatever their order. */
function combinationsOf(allowed: AllowedValues): string[] {
  const depth = allowed.order().length;
  const below = (branch: readonly string[]): string[] =>
    branch.length === depth
      ? [branch.toSorted(alphabetically).join(' ')]
      : allowed
          .allowedIn(branch)
          .flatMap(({ valueId }) => below([...branch, valueId]));
  return below([]).toSorted(alphabetically);
}

/**
 * Two to four attributes of up to three values, every branch allowing at
 * least one next: some attributes by a default and a few branches' own lists,
 * some by branches' own lists alone. The same for the same `seed`.
 */
function randomCompleteFamily(seed: number): {
  family: AllowedValues;
  newOrder: string[];
} {
  let state = seed;
  const below = (limit: number): number => {
    state = (state * 48_271) % 2_147_483_647;
    return state % limit;
  };
  const order = ['A', 'B', 'C', 'D'].slice(0, 2 + below(3));
  const some = (attribute: string): AllowedValue[] => {
    const all = [1, 2, 3].map((each) => ({
      valueId: `${attribute}${each}`,
      showInName: below(2) === 0,
    }));
    const picked = all.filter(() => below(2) === 0);
    return picked.length === 0 ? [all[below(3)]] : picked;
  };
  let family = AllowedValues.none(order);
  let branches: string[][] = [[]];
  for (const [position, attribute] of order.entries()) {
    const hasDefault = position === 0 || below(3) > 0;
    if (hasDefault) {
      family = family.withList(attribute, null, some(attribute));
    }
    for (const branch of branches) {
      if (position > 0 && (!hasDefault || below(3) === 0)) {
        family = family.withList(attribute, branch, some(attribute));
      }
    }
    branches = branches.flatMap((branch) =>
      family.allowedIn(branch).map(({ valueId }) => [...branch, valueId]),
    );
  }
  const newOrder = order
    .map((attribute) => ({ attribute, rank: below(1000) }))
    .toSorted((a, b) => a.rank - b.rank)
    .map(({ attribute }) => attribute);
  return { family, newOrder };
}

describe('AllowedValues', () => {
  describe('the values allowed in a branch', () => {
    it("are the branch's own list where it has one, else the attribute's default", () => {
      const sut = networkCable(
        list(SHIELD, ['مس', '0.52', 'ساده'], shown('U/UTP')),
      );

      expect(sut.allowedIn(['مس'])).toEqual(
        shown('0.40', '0.45', '0.50', '0.52'),
      );
      expect(sut.allowedIn(['مس', '0.52', 'ساده'])).toEqual(shown('U/UTP'));
      expect(sut.allowedIn(['مس', '0.52', 'ترکیبی'])).toEqual(
        shown('U/UTP', 'U/FTP'),
      );
    });

    it('are none before any is defined', () => {
      expect(AllowedValues.none(ORDER).allowedIn([])).toEqual([]);
    });
  });

  describe('setting a list', () => {
    it('replaces the default, leaving the branches with their own alone', () => {
      const sut = networkCable(list(TYPE, ['مس', '0.52'], shown('ترکیبی')));

      const changed = sut.withList(TYPE, null, shown('ساده'));

      expect(changed.allowedIn(['مس', '0.40'])).toEqual(shown('ساده'));
      expect(changed.allowedIn(['مس', '0.52'])).toEqual(shown('ترکیبی'));
    });

    it('drops a branch’s own list, which then follows the default', () => {
      const sut = networkCable(list(TYPE, ['مس', '0.52'], shown('ترکیبی')));

      const changed = sut.withList(TYPE, ['مس', '0.52'], null);

      expect(changed.allowedIn(['مس', '0.52'])).toEqual(TYPES);
    });

    it('drops the lists below a value no longer allowed there', () => {
      const changed = networkCable().withList(CONDUCTOR, null, shown('مس'));

      expect(
        changed.lists().filter((each) => each.attributeId === SIZE),
      ).toEqual([
        list(SIZE, null, []),
        list(SIZE, ['مس'], shown('0.40', '0.45', '0.50', '0.52')),
      ]);
    });
  });

  describe('reordering the tree', () => {
    it('keeps the same combinations, as defaults plus the branches that differ', () => {
      const sut = networkCable(
        list(SHIELD, ['مس', '0.52', 'ساده'], shown('U/UTP')),
      ).reordered([SIZE, CONDUCTOR, TYPE, SHIELD, BRAND]);

      expect(sut.lists()).toEqual([
        list(SIZE, null, shown('0.40', '0.45', '0.50', '0.52', '0.60')),
        list(CONDUCTOR, null, shown('مس', 'CCA')),
        list(CONDUCTOR, ['0.45'], shown('مس')),
        list(CONDUCTOR, ['0.52'], shown('مس')),
        list(CONDUCTOR, ['0.60'], shown('CCA')),
        list(TYPE, null, TYPES),
        list(SHIELD, null, shown('U/UTP', 'U/FTP')),
        list(SHIELD, ['0.52', 'مس', 'ساده'], shown('U/UTP')),
        list(BRAND, null, shown('Legrand')),
      ]);
    });

    it('gives the family its lists back when reordered back', () => {
      const there = networkCable().reordered([
        SIZE,
        CONDUCTOR,
        TYPE,
        SHIELD,
        BRAND,
      ]);

      const back = there.reordered(ORDER);

      for (const conductor of ['مس', 'CCA']) {
        expect(back.allowedIn([conductor])).toEqual(
          networkCable().allowedIn([conductor]),
        );
      }
    });

    // Review focus 4.
    it('shows a merged value in the name if any branch it came from showed it', () => {
      const sut = AllowedValues.of(
        [CONDUCTOR, TYPE],
        [
          list(CONDUCTOR, null, shown('مس', 'CCA')),
          list(TYPE, ['مس'], hidden('ساده', 'ترکیبی')),
          list(TYPE, ['CCA'], [...shown('ساده'), ...hidden('ترکیبی')]),
        ],
      );

      expect(sut.reordered([TYPE, CONDUCTOR]).allowedIn([])).toEqual([
        ...shown('ساده'),
        ...hidden('ترکیبی'),
      ]);
    });

    it('moves every default as it is while no branch has its own, whatever is missing', () => {
      const sut = AllowedValues.of(
        [CONDUCTOR, SIZE],
        [list(CONDUCTOR, null, []), list(SIZE, null, shown('0.40', '0.50'))],
      ).reordered([SIZE, CONDUCTOR]);

      expect(sut.lists()).toEqual([
        list(SIZE, null, shown('0.40', '0.50')),
        list(CONDUCTOR, null, []),
      ]);
    });

    it.each(Array.from({ length: 60 }, (_, seed) => [seed + 1]))(
      'leaves the combinations of a complete family as they were (random family %i)',
      (seed) => {
        const { family, newOrder } = randomCompleteFamily(seed);

        const changed = family.reordered(newOrder);

        expect(changed.order()).toEqual(newOrder);
        expect(combinationsOf(changed)).toEqual(combinationsOf(family));
      },
    );

    it('keeps the lists of a family whose other attribute has no values yet', () => {
      const sut = AllowedValues.of(
        [CONDUCTOR, SIZE, BRAND],
        [
          list(CONDUCTOR, null, shown('مس')),
          list(SIZE, null, shown('0.40', '0.50')),
        ],
      ).reordered([BRAND, SIZE, CONDUCTOR]);

      expect(sut.lists()).toEqual([
        list(BRAND, null, []),
        list(SIZE, null, shown('0.40', '0.50')),
        list(CONDUCTOR, null, shown('مس')),
      ]);
    });

    it('is refused past the cap on combinations', () => {
      const sut = AllowedValues.of(
        [CONDUCTOR, SIZE, TYPE],
        [
          list(CONDUCTOR, null, many('c', 100)),
          list(SIZE, null, many('s', 100)),
          list(TYPE, null, many('t', 21)),
          list(TYPE, ['c0', 's0'], many('t', 20)),
        ],
      );

      expect(() => sut.reordered([TYPE, SIZE, CONDUCTOR])).toThrow(
        ProductFamilyStructureTooLarge.over(200_000),
      );
    });
  });

  describe('the branches leading nowhere yet', () => {
    it('are none while every branch reaches the last attribute', () => {
      expect(networkCable().deadEnds(10)).toEqual([]);
    });

    it('are those where nothing is allowed next, by default or by their own list', () => {
      const sut = networkCable(list(TYPE, ['مس', '0.52'], [])).withList(
        CONDUCTOR,
        null,
        shown('مس', 'CCA', 'آلومینیوم'),
      );

      expect(sut.deadEnds(10)).toEqual([['آلومینیوم'], ['مس', '0.52']]);
    });

    it('are those stopped by an attribute without any values, as many as asked for', () => {
      const sut = AllowedValues.of(
        [CONDUCTOR, SIZE, BRAND],
        [
          list(CONDUCTOR, null, shown('مس', 'CCA')),
          list(SIZE, null, shown('0.40')),
          list(SIZE, ['CCA'], shown('0.50', '0.60')),
        ],
      );

      expect(sut.deadEnds(2)).toEqual([
        ['مس', '0.40'],
        ['CCA', '0.50'],
      ]);
    });
  });

  // Review focus 3.
  it('keeps the branch lists after an attribute added in the middle, one per value of it', () => {
    const sut = networkCable().withAttribute(
      PACKING,
      1,
      shown('حلقه', 'قرقره'),
    );

    expect(sut.order()).toEqual([
      CONDUCTOR,
      PACKING,
      SIZE,
      TYPE,
      SHIELD,
      BRAND,
    ]);
    const copper = shown('0.40', '0.45', '0.50', '0.52');
    expect(sut.allowedIn(['مس'])).toEqual(shown('حلقه', 'قرقره'));
    expect(sut.allowedIn(['مس', 'حلقه'])).toEqual(copper);
    expect(sut.allowedIn(['مس', 'قرقره'])).toEqual(copper);
    expect(sut.allowedIn(['CCA', 'قرقره'])).toEqual(
      shown('0.40', '0.50', '0.60'),
    );
  });

  it('merges the branch lists an attribute removed from the middle told apart', () => {
    const sut = networkCable(
      list(SHIELD, ['مس', '0.52', 'ساده'], shown('U/UTP')),
    );

    const changed = sut.withoutAttribute(CONDUCTOR);

    expect(changed.order()).toEqual([SIZE, TYPE, SHIELD, BRAND]);
    expect(changed.allowedIn([])).toEqual(
      shown('0.40', '0.45', '0.50', '0.52', '0.60'),
    );
    expect(changed.allowedIn(['0.52', 'ساده'])).toEqual(shown('U/UTP'));
    expect(changed.allowedIn(['0.40', 'ساده'])).toEqual(
      shown('U/UTP', 'U/FTP'),
    );
  });

  it('forgets a value removed altogether, and the lists below it', () => {
    const changed = networkCable().withoutValue('CCA');

    expect(changed.allowedIn([])).toEqual(shown('مس'));
    expect(changed.lists().some(({ branch }) => branch?.includes('CCA'))).toBe(
      false,
    );
  });
});
