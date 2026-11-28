import {
  AddedCompositionLine,
  CompositionChange,
} from '@framework/application';
import { StandardWeightRequired } from '@manufacturing-instructions/application/exceptions';

import { AddedLineWeights } from './added-line-weights';

const mi100 = { id: 'mi-100', miCode: 'MI-100' };
const mi200 = { id: 'mi-200', miCode: 'MI-200' };

function addedLine(
  overrides: Partial<AddedCompositionLine> = {},
): AddedCompositionLine {
  return {
    componentId: 'core',
    componentName: 'مغزی',
    materialId: 'tin',
    materialName: 'قلع',
    componentPosition: 0,
    materialPosition: 1,
    standardWeights: [
      { standardBomId: 'mi-100', weight: 20 },
      { standardBomId: 'mi-200', weight: 25 },
    ],
    ...overrides,
  };
}

function changeAdding(...added: AddedCompositionLine[]): CompositionChange {
  return {
    added,
    replacedComponents: [],
    replacedMaterials: [],
    finalComposition: [],
  };
}

function refusalOf(act: () => unknown): StandardWeightRequired {
  try {
    act();
  } catch (error) {
    if (error instanceof StandardWeightRequired) {
      return error;
    }
    throw error;
  }
  throw new Error('expected StandardWeightRequired');
}

// What `act` throws — `toThrow()` cannot take an exception class whose
// constructor is private, as the domain's named-constructor exceptions are.
function errorThrownBy(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
}

// Issue #136: every standard BOM of the corrected product takes each added
// line with its own standard weight, which the System Admin gives per
// standard BOM; `manufacturing-instructions` is where they are checked.
describe('AddedLineWeights', () => {
  it("answers each standard BOM's weight for an added line", () => {
    const sut = AddedLineWeights.of(changeAdding(addedLine()), [mi100, mi200]);

    expect(sut.weightFor('mi-200', addedLine())).toBe(25);
  });

  it('refuses an added line lacking a weight for a standard BOM of the product, naming what is missing', () => {
    const refusal = refusalOf(() =>
      AddedLineWeights.of(
        changeAdding(
          addedLine({
            standardWeights: [{ standardBomId: 'mi-100', weight: 20 }],
          }),
        ),
        [mi100, mi200],
      ),
    );

    expect(refusal.missing).toEqual([
      { miCode: 'MI-200', componentName: 'مغزی', materialName: 'قلع' },
    ]);
  });

  it.each([
    ['zero', 0],
    ['negative', -3],
  ])('counts a %s weight as missing', (_label, weight) => {
    const refusal = refusalOf(() =>
      AddedLineWeights.of(
        changeAdding(
          addedLine({
            standardWeights: [
              { standardBomId: 'mi-100', weight: 20 },
              { standardBomId: 'mi-200', weight },
            ],
          }),
        ),
        [mi100, mi200],
      ),
    );

    expect(refusal.missing).toEqual([
      { miCode: 'MI-200', componentName: 'مغزی', materialName: 'قلع' },
    ]);
  });

  it('lists every missing weight, standard BOM by standard BOM, line by line', () => {
    const armour = addedLine({
      componentId: 'armour',
      componentName: 'زره',
      materialId: 'steel',
      materialName: 'فولاد',
      standardWeights: [],
    });

    const refusal = refusalOf(() =>
      AddedLineWeights.of(
        changeAdding(addedLine({ standardWeights: [] }), armour),
        [mi100, mi200],
      ),
    );

    expect(refusal.missing).toEqual([
      { miCode: 'MI-100', componentName: 'مغزی', materialName: 'قلع' },
      { miCode: 'MI-100', componentName: 'زره', materialName: 'فولاد' },
      { miCode: 'MI-200', componentName: 'مغزی', materialName: 'قلع' },
      { miCode: 'MI-200', componentName: 'زره', materialName: 'فولاد' },
    ]);
  });

  it('refuses a weight for a standard BOM not of the product', () => {
    const refusal = refusalOf(() =>
      AddedLineWeights.of(
        changeAdding(
          addedLine({
            standardWeights: [
              { standardBomId: 'mi-100', weight: 20 },
              { standardBomId: 'mi-200', weight: 25 },
              { standardBomId: 'mi-999', weight: 5 },
            ],
          }),
        ),
        [mi100, mi200],
      ),
    );

    expect(refusal.unknownStandardBomIds).toEqual(['mi-999']);
    expect(refusal.missing).toEqual([]);
  });

  it('refuses any weight for a product with no standard BOM', () => {
    expect(
      errorThrownBy(() => AddedLineWeights.of(changeAdding(addedLine()), [])),
    ).toBeInstanceOf(StandardWeightRequired);
  });

  it('needs nothing for a change adding nothing', () => {
    expect(() =>
      AddedLineWeights.of(changeAdding(), [mi100, mi200]),
    ).not.toThrow();
  });
});
