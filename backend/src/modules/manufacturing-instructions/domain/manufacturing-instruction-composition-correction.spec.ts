import { Identity } from '@framework/domain';

import { ManufacturingInstructionEdited } from './events/manufacturing-instruction-edited.event';
import { ManufacturingInstructionMustHaveAtLeastOneComponent } from './exceptions/manufacturing-instruction-must-have-at-least-one-component.exception';
import { MiCompositionDuplicateEntry } from './exceptions/mi-composition-duplicate-entry.exception';
import { MiCompositionEntryClaimedTwice } from './exceptions/mi-composition-entry-claimed-twice.exception';
import { ManufacturingInstruction } from './manufacturing-instruction.aggregate';
import { MiCode } from './value/mi-code.vo';
import { MiComponentLine } from './value/mi-component-line.vo';
import { MiMaterialLine } from './value/mi-material-line.vo';
import { MiProduct } from './value/mi-product.vo';
import {
  RevisedComponentLine,
  RevisedMaterialLine,
} from './value/revised-component-line.vo';
import { StandardLength } from './value/standard-length.vo';

// Issue #136, moved from the product to the MI (ADR 0011): the System
// Admin's correction of an MI's composition in use — additions and
// replacements, and since issue #147 removals — classified against the MI's
// current lines by id.
const core = Identity.new();
const sheath = Identity.new();
const conductor = Identity.new();
const armour = Identity.new();
const copper = Identity.new();
const zinc = Identity.new();
const pvc = Identity.new();
const tin = Identity.new();
const aluminium = Identity.new();
const steel = Identity.new();

const material = (id: Identity, name: string) => MiMaterialLine.of(id, name);
const kept = (id: Identity, name: string) =>
  RevisedMaterialLine.kept(material(id, name));
const added = (id: Identity, name: string) =>
  RevisedMaterialLine.added(material(id, name));

/** MI-100 of «کابل»: مغزی (مس، روی), روکش (PVC). */
function cable(): ManufacturingInstruction {
  const mi = ManufacturingInstruction.register({
    miCode: MiCode.fromString('MI-100'),
    standardLength: StandardLength.of(305),
    product: MiProduct.of(Identity.new(), 'کابل', 'P-1'),
    components: [
      MiComponentLine.of(core, 'مغزی', [
        material(copper, 'مس'),
        material(zinc, 'روی'),
      ]),
      MiComponentLine.of(sheath, 'روکش', [material(pvc, 'PVC')]),
    ],
  });
  mi.releaseEvents();
  return mi;
}

const keptCore = (...extra: RevisedMaterialLine[]) =>
  RevisedComponentLine.kept(core, 'مغزی', [
    kept(copper, 'مس'),
    kept(zinc, 'روی'),
    ...extra,
  ]);
const keptSheath = () =>
  RevisedComponentLine.kept(sheath, 'روکش', [kept(pvc, 'PVC')]);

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

describe('ManufacturingInstruction — the System Admin’s correction of its composition (issue #136)', () => {
  describe('telling a correction apart', () => {
    it('is a correction adding a material to a component it keeps', () => {
      const sut = cable();

      const correction = sut.compositionCorrectionBy([
        keptCore(added(tin, 'قلع')),
        keptSheath(),
      ]);

      expect(correction).toEqual({
        added: [
          {
            componentId: core.asString(),
            componentName: 'مغزی',
            materialId: tin.asString(),
            materialName: 'قلع',
            componentPosition: 0,
            materialPosition: 2,
          },
        ],
        replacedComponents: [],
        replacedMaterials: [],
        removedComponents: [],
        removedMaterials: [],
        finalComposition: [
          {
            componentId: core.asString(),
            materialIds: [copper.asString(), zinc.asString(), tin.asString()],
          },
          { componentId: sheath.asString(), materialIds: [pvc.asString()] },
        ],
      });
    });

    it('is a correction adding a component, each of its materials an added line', () => {
      const sut = cable();

      const correction = sut.compositionCorrectionBy([
        keptCore(),
        keptSheath(),
        RevisedComponentLine.added(armour, 'زره', [added(steel, 'فولاد')]),
      ]);

      expect(correction?.added).toEqual([
        {
          componentId: armour.asString(),
          componentName: 'زره',
          materialId: steel.asString(),
          materialName: 'فولاد',
          componentPosition: 2,
          materialPosition: 0,
        },
      ]);
    });

    it('is a correction replacing a material of a component it keeps', () => {
      const sut = cable();

      const correction = sut.compositionCorrectionBy([
        RevisedComponentLine.kept(core, 'مغزی', [
          RevisedMaterialLine.replacing(
            copper,
            material(aluminium, 'آلومینیوم'),
          ),
          kept(zinc, 'روی'),
        ]),
        keptSheath(),
      ]);

      expect(correction?.replacedMaterials).toEqual([
        {
          componentId: core.asString(),
          previousMaterialId: copper.asString(),
          materialId: aluminium.asString(),
          name: 'آلومینیوم',
        },
      ]);
      expect(correction?.added).toEqual([]);
    });

    it('is a correction replacing a component, its materials kept under the new one', () => {
      const sut = cable();

      const correction = sut.compositionCorrectionBy([
        RevisedComponentLine.replacing(core, conductor, 'هادی', [
          kept(copper, 'مس'),
          RevisedMaterialLine.replacing(zinc, material(tin, 'قلع')),
        ]),
        keptSheath(),
      ]);

      expect(correction?.replacedComponents).toEqual([
        {
          previousComponentId: core.asString(),
          componentId: conductor.asString(),
          name: 'هادی',
        },
      ]);
      expect(correction?.replacedMaterials).toEqual([
        {
          componentId: conductor.asString(),
          previousMaterialId: zinc.asString(),
          materialId: tin.asString(),
          name: 'قلع',
        },
      ]);
    });

    it('lets a reordering ride along with a correction, in the final composition', () => {
      const sut = cable();

      const correction = sut.compositionCorrectionBy([
        keptSheath(),
        keptCore(added(tin, 'قلع')),
      ]);

      expect(correction?.finalComposition.map((c) => c.componentId)).toEqual([
        sheath.asString(),
        core.asString(),
      ]);
      expect(correction?.added[0].componentPosition).toBe(1);
    });

    it('is a correction removing a component, its materials going with it (issue #147)', () => {
      const sut = cable();

      const correction = sut.compositionCorrectionBy([keptCore()]);

      expect(correction).toEqual({
        added: [],
        replacedComponents: [],
        replacedMaterials: [],
        removedComponents: [{ componentId: sheath.asString() }],
        removedMaterials: [],
        finalComposition: [
          {
            componentId: core.asString(),
            materialIds: [copper.asString(), zinc.asString()],
          },
        ],
      });
    });

    it('is a correction removing a material of a component it keeps, whatever else it adds', () => {
      const sut = cable();

      const correction = sut.compositionCorrectionBy([
        RevisedComponentLine.kept(core, 'مغزی', [
          kept(copper, 'مس'),
          added(tin, 'قلع'),
        ]),
        keptSheath(),
      ]);

      expect(correction?.removedMaterials).toEqual([
        { componentId: core.asString(), materialId: zinc.asString() },
      ]);
      expect(correction?.added.map((line) => line.materialName)).toEqual([
        'قلع',
      ]);
    });

    it('names a material removed from a component it replaces by the component after replacement', () => {
      const sut = cable();

      const correction = sut.compositionCorrectionBy([
        RevisedComponentLine.replacing(core, conductor, 'هادی', [
          kept(copper, 'مس'),
        ]),
        keptSheath(),
      ]);

      expect(correction?.removedMaterials).toEqual([
        { componentId: conductor.asString(), materialId: zinc.asString() },
      ]);
    });

    it('reads a component removed and added again by name as a removal and an addition', () => {
      const sut = cable();

      const correction = sut.compositionCorrectionBy([
        keptCore(),
        RevisedComponentLine.added(sheath, 'روکش', [added(pvc, 'PVC')]),
      ]);

      expect([
        correction?.removedComponents,
        correction?.added.map((line) => line.materialName),
      ]).toEqual([[{ componentId: sheath.asString() }], ['PVC']]);
    });

    it('is no correction for its composition resent as it is', () => {
      expect(
        cable().compositionCorrectionBy([keptCore(), keptSheath()]),
      ).toBeNull();
    });

    it('is no correction for a reordering alone', () => {
      expect(
        cable().compositionCorrectionBy([keptSheath(), keptCore()]),
      ).toBeNull();
    });

    it('reads a line replaced by itself as kept', () => {
      expect(
        cable().compositionCorrectionBy([
          RevisedComponentLine.replacing(core, core, 'مغزی', [
            RevisedMaterialLine.replacing(copper, material(copper, 'مس')),
            kept(zinc, 'روی'),
          ]),
          keptSheath(),
        ]),
      ).toBeNull();
    });
  });

  // Issue #147: a removal may leave the corrected composition without the
  // lines an MI must hold, or claim a line it removes.
  describe('refusing a correction the MI cannot hold', () => {
    it('refuses a correction removing every component', () => {
      const sut = cable();

      expect(errorThrownBy(() => sut.correctComposition([]))).toBeInstanceOf(
        ManufacturingInstructionMustHaveAtLeastOneComponent,
      );
      expect(sut.components()).toHaveLength(2);
    });

    it('refuses a component replaced by one the same correction removes', () => {
      const error = errorThrownBy(() =>
        cable().compositionCorrectionBy([
          RevisedComponentLine.replacing(core, sheath, 'روکش', [
            kept(copper, 'مس'),
            kept(zinc, 'روی'),
          ]),
        ]),
      );

      expect(error).toBeInstanceOf(MiCompositionDuplicateEntry);
      expect((error as MiCompositionDuplicateEntry).componentName).toBe('روکش');
    });

    it('refuses a material replaced by one the same correction removes from its component', () => {
      const error = errorThrownBy(() =>
        cable().compositionCorrectionBy([
          RevisedComponentLine.kept(core, 'مغزی', [
            RevisedMaterialLine.replacing(copper, material(zinc, 'روی')),
          ]),
          keptSheath(),
        ]),
      );

      expect(error).toBeInstanceOf(MiCompositionDuplicateEntry);
      expect((error as MiCompositionDuplicateEntry).materialName).toBe('روی');
    });
  });

  describe('correcting it', () => {
    it('gives the MI the corrected composition, its kept lines keeping the names they recorded', () => {
      const sut = cable();

      sut.correctComposition([
        RevisedComponentLine.kept(core, 'نام دیگر', [
          kept(copper, 'نام دیگر'),
          kept(zinc, 'روی'),
          added(tin, 'قلع'),
        ]),
        keptSheath(),
      ]);

      expect(sut.components()).toEqual([
        MiComponentLine.of(core, 'مغزی', [
          material(copper, 'مس'),
          material(zinc, 'روی'),
          material(tin, 'قلع'),
        ]),
        MiComponentLine.of(sheath, 'روکش', [material(pvc, 'PVC')]),
      ]);
    });

    it('records one ManufacturingInstructionEdited with the composition before and after', () => {
      const sut = cable();

      sut.correctComposition([
        RevisedComponentLine.kept(core, 'مغزی', [
          RevisedMaterialLine.replacing(
            copper,
            material(aluminium, 'آلومینیوم'),
          ),
          kept(zinc, 'روی'),
        ]),
        keptSheath(),
      ]);

      expect(sut.releaseEvents()).toEqual([
        new ManufacturingInstructionEdited(sut.id.asString(), 'MI-100', [], {
          previous: [
            { name: 'مغزی', materials: [{ name: 'مس' }, { name: 'روی' }] },
            { name: 'روکش', materials: [{ name: 'PVC' }] },
          ],
          current: [
            {
              name: 'مغزی',
              materials: [{ name: 'آلومینیوم' }, { name: 'روی' }],
            },
            { name: 'روکش', materials: [{ name: 'PVC' }] },
          ],
        }),
      ]);
    });

    it('carries a standard length corrected in the same edit in that one event', () => {
      const sut = cable();

      sut.correctComposition([keptCore(added(tin, 'قلع')), keptSheath()], {
        miCode: sut.miCode(),
        standardLength: StandardLength.of(310),
        product: sut.product(),
      });

      const events = sut.releaseEvents() as ManufacturingInstructionEdited[];
      expect(events).toHaveLength(1);
      expect(events[0].changes).toEqual([
        { field: 'standardLength', previousValue: '305', newValue: '310' },
      ]);
      expect(sut.standardLength()).toEqual(StandardLength.of(310));
    });

    it('refuses a material added twice to one component, changing nothing', () => {
      const sut = cable();

      expect(
        errorThrownBy(() =>
          sut.correctComposition([
            keptCore(added(tin, 'قلع'), added(tin, 'قلع')),
            keptSheath(),
          ]),
        ),
      ).toEqual(MiCompositionDuplicateEntry.forMaterial('مغزی', 'قلع'));
      expect(sut.releaseEvents()).toEqual([]);
    });

    it('refuses a replacement making a component the MI already has', () => {
      const sut = cable();

      expect(
        errorThrownBy(() =>
          sut.correctComposition([
            keptCore(),
            RevisedComponentLine.replacing(sheath, core, 'مغزی', [
              kept(pvc, 'PVC'),
            ]),
          ]),
        ),
      ).toEqual(MiCompositionDuplicateEntry.forComponent('مغزی'));
    });

    it('refuses one line kept and replaced at once, naming the entry claimed twice', () => {
      const sut = cable();

      expect(
        errorThrownBy(() =>
          sut.correctComposition([
            keptCore(),
            keptSheath(),
            RevisedComponentLine.replacing(sheath, armour, 'زره', [
              kept(pvc, 'PVC'),
            ]),
          ]),
        ),
      ).toEqual(MiCompositionEntryClaimedTwice.forComponent(sheath.asString()));
      expect(sut.releaseEvents()).toEqual([]);
    });

    it('removes a material and a component, recorded as the composition before and after', () => {
      const sut = cable();

      sut.correctComposition([
        RevisedComponentLine.kept(core, 'مغزی', [kept(copper, 'مس')]),
      ]);

      expect(sut.releaseEvents()).toEqual([
        new ManufacturingInstructionEdited(sut.id.asString(), 'MI-100', [], {
          previous: [
            { name: 'مغزی', materials: [{ name: 'مس' }, { name: 'روی' }] },
            { name: 'روکش', materials: [{ name: 'PVC' }] },
          ],
          current: [{ name: 'مغزی', materials: [{ name: 'مس' }] }],
        }),
      ]);
    });

    it('refuses an edit that is no correction', () => {
      const sut = cable();

      expect(() => sut.correctComposition([keptSheath(), keptCore()])).toThrow(
        'The edited composition is no correction',
      );
    });
  });
});
