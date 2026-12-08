import { Identity } from '@framework/domain';

import { ManufacturingInstructionEdited } from './events/manufacturing-instruction-edited.event';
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

// Telling what an edit of an MI is (ADR 0011, issues #122, #126, #136, #147) —
// what decides whether it passes the lock on an MI in use — and applying it
// as told.
const core = Identity.new();
const sheath = Identity.new();
const armour = Identity.new();
const copper = Identity.new();
const pvc = Identity.new();
const tin = Identity.new();
const steel = Identity.new();
const product = MiProduct.of(Identity.new(), 'کابل', 'P-1');

const kept = (id: Identity, name: string) =>
  RevisedMaterialLine.kept(MiMaterialLine.of(id, name));
const keptCore = (...extra: RevisedMaterialLine[]) =>
  RevisedComponentLine.kept(core, 'مغزی', [kept(copper, 'مس'), ...extra]);
const keptSheath = () =>
  RevisedComponentLine.kept(sheath, 'روکش', [kept(pvc, 'PVC')]);

/** MI-100 of «کابل»: مغزی (مس), روکش (PVC). */
function cable(): ManufacturingInstruction {
  const mi = ManufacturingInstruction.register({
    miCode: MiCode.fromString('MI-100'),
    standardLength: StandardLength.of(305),
    product,
    components: [
      MiComponentLine.of(core, 'مغزی', [MiMaterialLine.of(copper, 'مس')]),
      MiComponentLine.of(sheath, 'روکش', [MiMaterialLine.of(pvc, 'PVC')]),
    ],
  });
  mi.releaseEvents();
  return mi;
}

function request(
  overrides: {
    miCode?: string;
    standardLength?: number;
    productId?: Identity;
    components?: RevisedComponentLine[] | null;
  } = {},
) {
  return {
    miCode: MiCode.fromString(overrides.miCode ?? 'MI-100'),
    standardLength: StandardLength.of(overrides.standardLength ?? 305),
    productId: overrides.productId ?? product.productId(),
    components: overrides.components,
  };
}

describe('ManufacturingInstruction — telling an edit apart', () => {
  it('is unchanged in composition when none is sent, and correctable when only the standard length changes', () => {
    const revision = cable().classifyRevision(
      request({ standardLength: 310 }),
      false,
    );

    expect([revision.kind(), revision.changesOnlyCorrectableFields()]).toEqual([
      'unchanged',
      true,
    ]);
  });

  it('is unchanged in composition when its own lines are resent in order', () => {
    const revision = cable().classifyRevision(
      request({ components: [keptCore(), keptSheath()] }),
      false,
    );

    expect([revision.kind(), revision.changesOnlyCorrectableFields()]).toEqual([
      'unchanged',
      true,
    ]);
  });

  it('changes more than correctable fields for another MI code or another product not granted as a correction', () => {
    const sut = cable();

    expect(
      [
        sut.classifyRevision(request({ miCode: 'MI-200' }), false),
        sut.classifyRevision(request({ productId: Identity.new() }), false),
      ].map((revision) => revision.changesOnlyCorrectableFields()),
    ).toEqual([false, false]);
  });

  it('corrects only correctable fields for another MI code or another product the System Admin was granted (issue #147)', () => {
    const sut = cable();

    expect(
      [
        sut.classifyRevision(request({ miCode: 'MI-200' }), true),
        sut.classifyRevision(request({ productId: Identity.new() }), true),
        sut.classifyRevision(
          request({
            miCode: 'MI-200',
            components: [keptSheath(), keptCore()],
          }),
          true,
        ),
      ].map((revision) => [
        revision.kind(),
        revision.changesOnlyCorrectableFields(),
      ]),
    ).toEqual([
      ['unchanged', true],
      ['unchanged', true],
      ['reorder', true],
    ]);
  });

  it('is a reordering for its own lines in another order, naming the new order', () => {
    const revision = cable().classifyRevision(
      request({ components: [keptSheath(), keptCore()] }),
      false,
    );

    expect([
      revision.kind(),
      revision.changesOnlyCorrectableFields(),
      revision.reorderedComponentIds(),
    ]).toEqual(['reorder', true, [sheath.asString(), core.asString()]]);
  });

  it('is a correction for an addition the System Admin was granted, carrying what it changes', () => {
    const revision = cable().classifyRevision(
      request({
        components: [
          keptCore(RevisedMaterialLine.added(MiMaterialLine.of(tin, 'قلع'))),
          keptSheath(),
        ],
      }),
      true,
    );

    expect([
      revision.kind(),
      revision.changesOnlyCorrectableFields(),
      revision.correction()?.added.map((line) => line.materialName),
    ]).toEqual(['correction', true, ['قلع']]);
  });

  it('is a replacement for the same addition not granted as a correction', () => {
    const revision = cable().classifyRevision(
      request({
        components: [
          keptCore(RevisedMaterialLine.added(MiMaterialLine.of(tin, 'قلع'))),
          keptSheath(),
        ],
      }),
      false,
    );

    expect([
      revision.kind(),
      revision.changesOnlyCorrectableFields(),
      revision.correction(),
    ]).toEqual(['replacement', false, null]);
  });

  it('is a correction for a removal the System Admin was granted, with another MI code and product besides (issue #147)', () => {
    const revision = cable().classifyRevision(
      request({
        miCode: 'MI-200',
        productId: Identity.new(),
        components: [keptCore()],
      }),
      true,
    );

    expect([
      revision.kind(),
      revision.changesOnlyCorrectableFields(),
      revision.correction()?.removedComponents,
    ]).toEqual(['correction', true, [{ componentId: sheath.asString() }]]);
  });

  it('is a replacement for the same removal not granted as a correction', () => {
    const revision = cable().classifyRevision(
      request({ components: [keptCore()] }),
      false,
    );

    expect([revision.kind(), revision.changesOnlyCorrectableFields()]).toEqual([
      'replacement',
      false,
    ]);
  });

  // Review (issue #147): a revision two lines of which stand for one is
  // refused before the System Admin's correction is told apart.
  it('refuses a revision two lines of which stand for one, before telling it apart', () => {
    let refusal: unknown;
    try {
      cable().classifyRevision(
        request({
          components: [
            keptCore(),
            RevisedComponentLine.replacing(core, armour, 'زره', [
              kept(copper, 'مس'),
            ]),
          ],
        }),
        true,
      );
    } catch (error) {
      refusal = error;
    }

    expect(refusal).toBeInstanceOf(MiCompositionEntryClaimedTwice);
  });

  it('is a replacement for a composition sent but not resolvable', () => {
    const revision = cable().classifyRevision(
      request({ components: null }),
      true,
    );

    expect([revision.kind(), revision.changesOnlyCorrectableFields()]).toEqual([
      'replacement',
      false,
    ]);
  });
});

describe('ManufacturingInstruction — applying an edit as told', () => {
  it('applies a correction keeping the names its kept lines recorded', () => {
    const sut = cable();
    const revision = sut.classifyRevision(
      request({
        components: [
          RevisedComponentLine.kept(core, 'نام دیگر', [
            kept(copper, 'مس'),
            RevisedMaterialLine.added(MiMaterialLine.of(tin, 'قلع')),
          ]),
          keptSheath(),
        ],
      }),
      true,
    );

    sut.revise(revision, product);

    expect(sut.components()[0].name()).toBe('مغزی');
    expect(
      sut
        .components()[0]
        .materials()
        .map((line) => line.name()),
    ).toEqual(['مس', 'قلع']);
  });

  it('applies the System Admin’s removal with another MI code and product, in one ManufacturingInstructionEdited', () => {
    const sut = cable();
    const flexible = MiProduct.of(Identity.new(), 'کابل افشان', 'P-2');
    const revision = sut.classifyRevision(
      request({
        miCode: 'MI-200',
        productId: flexible.productId(),
        components: [keptCore()],
      }),
      true,
    );

    sut.revise(revision, flexible);

    expect(sut.releaseEvents()).toEqual([
      new ManufacturingInstructionEdited(
        sut.id.asString(),
        'MI-200',
        [
          { field: 'miCode', previousValue: 'MI-100', newValue: 'MI-200' },
          {
            field: 'productId',
            previousValue: product.productId().asString(),
            newValue: flexible.productId().asString(),
          },
          {
            field: 'productName',
            previousValue: 'کابل',
            newValue: 'کابل افشان',
          },
          { field: 'productCode', previousValue: 'P-1', newValue: 'P-2' },
        ],
        {
          previous: [
            { name: 'مغزی', materials: [{ name: 'مس' }] },
            { name: 'روکش', materials: [{ name: 'PVC' }] },
          ],
          current: [{ name: 'مغزی', materials: [{ name: 'مس' }] }],
        },
      ),
    ]);
    expect([sut.miCode().asString(), sut.product()]).toEqual([
      'MI-200',
      flexible,
    ]);
  });

  it('applies a replacement wholesale', () => {
    const sut = cable();
    const revision = sut.classifyRevision(
      request({
        components: [
          RevisedComponentLine.added(armour, 'زره', [
            RevisedMaterialLine.added(MiMaterialLine.of(steel, 'فولاد')),
          ]),
        ],
      }),
      false,
    );

    sut.revise(revision, product);

    expect(sut.components().map((line) => line.name())).toEqual(['زره']);
  });

  it('applies a reordering as one componentOrder line', () => {
    const sut = cable();
    const revision = sut.classifyRevision(
      request({ components: [keptSheath(), keptCore()] }),
      false,
    );

    sut.revise(revision, product);

    expect(
      (sut.releaseEvents()[0] as ManufacturingInstructionEdited).changes,
    ).toEqual([
      {
        field: 'componentOrder',
        previousValue: 'مغزی، روکش',
        newValue: 'روکش، مغزی',
      },
    ]);
  });

  it('refuses to apply a composition that was never resolved', () => {
    const sut = cable();
    const revision = sut.classifyRevision(request({ components: null }), true);

    expect(() => sut.revise(revision, product)).toThrow('never resolved');
  });

  it('refuses another product than the one the edit was told with', () => {
    const sut = cable();
    const revision = sut.classifyRevision(request(), false);

    expect(() =>
      sut.revise(revision, MiProduct.of(Identity.new(), 'دیگر', null)),
    ).toThrow('was told with product');
  });
});
