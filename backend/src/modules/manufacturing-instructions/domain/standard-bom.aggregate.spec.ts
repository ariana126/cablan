import { Identity } from '@framework/domain';

import { StandardBomDeleted } from './events/standard-bom-deleted.event';
import { StandardBomEdited } from './events/standard-bom-edited.event';
import { StandardBomRegistered } from './events/standard-bom-registered.event';
import { StandardBomLineNotInMi } from './exceptions/standard-bom-line-not-in-mi.exception';
import { StandardBomManufacturingInstructionImmutable } from './exceptions/standard-bom-manufacturing-instruction-immutable.exception';
import { StandardBomWeightMissing } from './exceptions/standard-bom-weight-missing.exception';
import { StandardBomWeightRepeated } from './exceptions/standard-bom-weight-repeated.exception';
import { StandardBom, StandardBomWeight } from './standard-bom.aggregate';
import { MiCode } from './value/mi-code.vo';
import { MiComponentLine } from './value/mi-component-line.vo';
import { MiMaterialLine } from './value/mi-material-line.vo';
import { MiRecipe } from './value/mi-recipe';
import { MiReference } from './value/mi-reference.vo';
import { StandardBomComponentLine } from './value/standard-bom-component-line.vo';
import { StandardBomMaterialLine } from './value/standard-bom-material-line.vo';
import { StandardLength } from './value/standard-length.vo';
import { Weight } from './value/weight.vo';

const miId = Identity.new();
const conductor = Identity.new();
const sheath = Identity.new();
const copper = Identity.new();
const tin = Identity.new();
const pvc = Identity.new();

// MI-100 of «کابل NYY»: هادی (مس، قلع), روکش (PVC).
const mi = MiReference.of(
  miId,
  MiCode.fromString('MI-100'),
  StandardLength.of(305),
  'کابل NYY',
);
const recipe: MiRecipe = {
  manufacturingInstructionId: miId,
  components: [
    MiComponentLine.of(conductor, 'هادی', [
      MiMaterialLine.of(copper, 'مس'),
      MiMaterialLine.of(tin, 'قلع'),
    ]),
    MiComponentLine.of(sheath, 'روکش', [MiMaterialLine.of(pvc, 'PVC')]),
  ],
};

const weight = (
  componentId: Identity,
  materialId: Identity,
  grams: number,
): StandardBomWeight => ({
  componentId,
  materialId,
  weight: Weight.ofGrams(grams),
});

const everyWeight = (copperGrams = 100) => [
  weight(conductor, copper, copperGrams),
  weight(conductor, tin, 5),
  weight(sheath, pvc, 40),
];

function registered(weights: StandardBomWeight[] = everyWeight()): StandardBom {
  return StandardBom.register(
    { recipe, weights, active: true, description: 'اولیه' },
    mi,
  );
}

function existing(): StandardBom {
  const standardBom = registered();
  standardBom.releaseEvents();
  return standardBom;
}

function errorThrownBy(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('StandardBom', () => {
  describe('registering it for an MI', () => {
    it('weighs the MI’s composition, in the MI’s order, whatever order the weights came in', () => {
      const sut = registered([
        weight(sheath, pvc, 40),
        weight(conductor, tin, 5),
        weight(conductor, copper, 100),
      ]);

      expect(sut.manufacturingInstructionId()).toEqual(miId);
      expect(sut.components()).toEqual([
        StandardBomComponentLine.of(conductor, 'هادی', [
          StandardBomMaterialLine.of(copper, 'مس', Weight.ofGrams(100)),
          StandardBomMaterialLine.of(tin, 'قلع', Weight.ofGrams(5)),
        ]),
        StandardBomComponentLine.of(sheath, 'روکش', [
          StandardBomMaterialLine.of(pvc, 'PVC', Weight.ofGrams(40)),
        ]),
      ]);
    });

    it('records a StandardBomRegistered carrying its MI’s code, length and product with its weights', () => {
      const sut = registered();

      expect(sut.releaseEvents()).toEqual([
        new StandardBomRegistered(sut.id.asString(), {
          manufacturingInstructionId: miId.asString(),
          miCode: 'MI-100',
          standardLength: 305,
          active: true,
          description: 'اولیه',
          productName: 'کابل NYY',
          components: [
            {
              name: 'هادی',
              materials: [
                { name: 'مس', weightInGrams: 100 },
                { name: 'قلع', weightInGrams: 5 },
              ],
            },
            { name: 'روکش', materials: [{ name: 'PVC', weightInGrams: 40 }] },
          ],
        }),
      ]);
    });

    it('refuses weights missing a line, naming every missing line in the MI’s order', () => {
      expect(
        errorThrownBy(() => registered([weight(conductor, tin, 5)])),
      ).toEqual(
        StandardBomWeightMissing.of([
          { componentName: 'هادی', materialName: 'مس' },
          { componentName: 'روکش', materialName: 'PVC' },
        ]),
      );
    });

    it('refuses a weight for a line the MI does not hold', () => {
      const steel = Identity.new();

      expect(
        errorThrownBy(() =>
          registered([...everyWeight(), weight(sheath, steel, 10)]),
        ),
      ).toEqual(StandardBomLineNotInMi.of(sheath.asString(), steel.asString()));
    });

    it('refuses a material of one component weighed under another', () => {
      expect(
        errorThrownBy(() =>
          registered([...everyWeight(), weight(sheath, copper, 10)]),
        ),
      ).toEqual(
        StandardBomLineNotInMi.of(sheath.asString(), copper.asString()),
      );
    });

    it('refuses one line weighed twice', () => {
      expect(
        errorThrownBy(() =>
          registered([...everyWeight(), weight(conductor, tin, 6)]),
        ),
      ).toEqual(
        StandardBomWeightRepeated.of(conductor.asString(), tin.asString()),
      );
    });
  });

  describe('editing it', () => {
    it('never moves to another MI', () => {
      const sut = existing();
      const otherMi = Identity.new();

      expect(
        errorThrownBy(() =>
          sut.edit({ manufacturingInstructionId: otherMi, active: false }, mi),
        ),
      ).toEqual(
        StandardBomManufacturingInstructionImmutable.of(
          sut.id.asString(),
          otherMi.asString(),
        ),
      );
      expect(sut.releaseEvents()).toEqual([]);
    });

    it('takes its own MI, sent again, as no change', () => {
      const sut = existing();

      sut.edit({ manufacturingInstructionId: miId }, mi);

      expect(sut.releaseEvents()).toEqual([]);
    });

    // A standard BOM in use may have its weights corrected, never its lines
    // (registring-standard-bom: «اجزا و مواد اولیه … را نمی تواند تغییر دهد»).
    it('tells whether weights would change its lines — one too many or one too few — whatever their grams or order', () => {
      const sut = existing();
      const other = Identity.new();

      expect({
        same: sut.changesLines(everyWeight(120).toReversed()),
        tooMany: sut.changesLines([...everyWeight(), weight(sheath, other, 1)]),
        tooFew: sut.changesLines(everyWeight().slice(0, 2)),
        swapped: sut.changesLines([
          weight(conductor, copper, 100),
          weight(conductor, tin, 5),
          weight(sheath, other, 40),
        ]),
      }).toEqual({ same: false, tooMany: true, tooFew: true, swapped: true });
    });

    it('tells whether it is of an MI', () => {
      const sut = existing();

      expect([sut.isOf(miId), sut.isOf(Identity.new())]).toEqual([true, false]);
    });

    it('records its description and active flag as changed, one line each', () => {
      const sut = existing();

      sut.edit({ description: 'اصلاح شده', active: false }, mi);

      expect(sut.releaseEvents()).toEqual([
        new StandardBomEdited(
          sut.id.asString(),
          'MI-100',
          305,
          'اصلاح شده',
          false,
          [
            {
              field: 'description',
              previousValue: 'اولیه',
              newValue: 'اصلاح شده',
            },
            { field: 'active', previousValue: 'true', newValue: 'false' },
          ],
          null,
        ),
      ]);
    });

    it('records new weights with the composition before and after', () => {
      const sut = existing();

      sut.edit({ weights: everyWeight(105) }, mi);

      const [event] = sut.releaseEvents() as StandardBomEdited[];
      expect(event.changes).toEqual([]);
      expect(event.replacedComposition?.previous[0].materials[0]).toEqual({
        name: 'مس',
        weightInGrams: 100,
      });
      expect(event.replacedComposition?.current[0].materials[0]).toEqual({
        name: 'مس',
        weightInGrams: 105,
      });
    });

    it('records nothing for an edit changing nothing', () => {
      const sut = existing();

      sut.edit(
        { description: 'اولیه', active: true, weights: everyWeight() },
        mi,
      );

      expect(sut.releaseEvents()).toEqual([]);
    });

    it('holds new weights to its own lines, changing nothing when one is missing', () => {
      const sut = existing();

      expect(
        errorThrownBy(() =>
          sut.edit({ weights: [weight(conductor, copper, 120)] }, mi),
        ),
      ).toBeInstanceOf(StandardBomWeightMissing);
      expect(sut.components()[0].materials()[0].weight()).toEqual(
        Weight.ofGrams(100),
      );
    });

    it('refuses its MI’s particulars from another MI', () => {
      const other = MiReference.of(
        Identity.new(),
        MiCode.fromString('MI-200'),
        StandardLength.of(305),
        'کابل NYY',
      );

      expect(() => existing().edit({ active: false }, other)).toThrow(
        'given for a standard BOM of MI',
      );
    });
  });

  it('deleting it records a StandardBomDeleted carrying it as it stood', () => {
    const sut = existing();

    sut.delete(mi);

    const events = sut.releaseEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toBeInstanceOf(StandardBomDeleted);
    expect((events[0] as StandardBomDeleted).snapshot.miCode).toBe('MI-100');
  });

  it('holds its MI by id alone, its particulars read through the MI', () => {
    expect(existing().manufacturingInstructionId()).toEqual(miId);
    expect('miCode' in existing()).toBe(false);
  });

  it('reconstructing it from persistence records no event', () => {
    const sut = StandardBom.fromPersistence(Identity.new(), {
      manufacturingInstructionId: miId,
      active: true,
      description: undefined,
      components: existing().components(),
    });

    expect(sut.releaseEvents()).toEqual([]);
  });
});
