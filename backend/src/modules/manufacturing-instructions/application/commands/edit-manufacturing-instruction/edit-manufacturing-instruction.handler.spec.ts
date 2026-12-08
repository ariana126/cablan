import {
  ApplyToRelatedRecords,
  RecordHasDependents,
} from '@framework/application';
import { Identity, Role } from '@framework/domain';
import {
  ManufacturingInstructionComponentMustHaveAtLeastOneMaterial,
  ManufacturingInstructionCompositionEntryNotFound,
  ManufacturingInstructionMustHaveAtLeastOneComponent,
  ManufacturingInstructionProductNotFound,
  MiCodeAlreadyExists,
  StandardWeightRequired,
} from '@manufacturing-instructions/application/exceptions';
import {
  catalogIds,
  ManufacturingInstructionsHarness,
} from '@manufacturing-instructions/application/support/manufacturing-instructions-harness';
import { ManufacturingInstructionEdited } from '@manufacturing-instructions/domain/events/manufacturing-instruction-edited.event';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { StandardLength } from '@manufacturing-instructions/domain/value/standard-length.vo';

import { EditMiComponentInput } from '../manufacturing-instruction-component.input';
import { EditManufacturingInstructionCommand } from './edit-manufacturing-instruction.command';
import { EditManufacturingInstructionHandler } from './edit-manufacturing-instruction.handler';

const { conductor, sheath, armour, copper, aluminium, tin, pvc, steel } =
  catalogIds;

const systemAdminConfirmed = ApplyToRelatedRecords.askedBy(
  Role.SystemAdmin,
  true,
);
const managementConfirmed = ApplyToRelatedRecords.askedBy(
  Role.Management,
  true,
);

/** هادی (مسی، قلع), روکش (PVC) — the harness MI's composition, as an edit sends it. */
const asItIs = (): EditMiComponentInput[] => [
  {
    componentId: conductor,
    materials: [{ materialId: copper }, { materialId: tin }],
  },
  { componentId: sheath, materials: [{ materialId: pvc }] },
];

function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {},
    (error: unknown) => error,
  );
}

function setUp() {
  const harness = new ManufacturingInstructionsHarness();
  const sut = new EditManufacturingInstructionHandler(
    harness.mis,
    harness.standardBoms,
    harness.compositionFactory,
    harness.recordDependencies,
    harness.reads.manufacturingInstructions,
    harness.unitOfWork,
  );
  const mi = harness.mi();
  const edit = (
    fields: {
      applyToRelatedRecords?: ApplyToRelatedRecords;
      miCode?: string;
      standardLength?: number;
      productId?: Identity;
      components?: EditMiComponentInput[];
      standardWeights?: {
        standardBomId: string;
        componentId: string;
        materialId: string;
        weight: number;
      }[];
    } = {},
  ) =>
    new EditManufacturingInstructionCommand(
      mi.id,
      fields.applyToRelatedRecords,
      fields.miCode === undefined
        ? undefined
        : MiCode.fromString(fields.miCode),
      fields.standardLength === undefined
        ? undefined
        : StandardLength.of(fields.standardLength),
      fields.productId,
      fields.components,
      fields.standardWeights,
    );
  return { harness, sut, mi, edit };
}

function inUse() {
  const context = setUp();
  context.harness.inUse(
    { type: 'ManufacturingInstruction', id: context.mi.id },
    'daily-bom',
  );
  return context;
}

function withStandardBoms() {
  const context = setUp();
  const first = context.harness.standardBom(
    context.mi,
    '2026-11-01T08:00:00.000Z',
  );
  const second = context.harness.standardBom(
    context.mi,
    '2026-11-02T08:00:00.000Z',
  );
  context.harness.inUse(
    { type: 'ManufacturingInstruction', id: context.mi.id },
    'standard-bom',
    'MI-100',
  );
  return { ...context, first, second };
}

const addingAluminium = (): EditMiComponentInput[] => {
  const [conductorLine, sheathLine] = asItIs();
  return [
    {
      ...conductorLine,
      materials: [...conductorLine.materials, { materialId: aluminium }],
    },
    sheathLine,
  ];
};

describe('EditManufacturingInstructionHandler', () => {
  // Review: the weights check reads the MI's standard BOMs under the MI's
  // lock, as registering a standard BOM takes it — so none is registered
  // between the check and the correction.
  it('edits its MI held locked, inside its unit of work', async () => {
    const { harness, sut, mi, edit } = setUp();

    await sut.execute(edit({ standardLength: 310 }));

    expect(harness.mis.locked).toEqual([mi.id.asString()]);
  });

  describe('an MI nothing references', () => {
    it('takes a new code, length and product, read back as the edit leaves it', async () => {
      const { harness, sut, edit } = setUp();

      const edited = await sut.execute(
        edit({
          miCode: 'MI-200',
          standardLength: 310,
          productId: harness.otherProductId,
        }),
      );

      expect(edited).toMatchObject({
        miCode: 'MI-200',
        standardLength: 310,
        productId: harness.otherProductId.asString(),
        productName: 'کابل افشان',
        productCode: 'P-2',
      });
    });

    it('takes a new composition, wholesale', async () => {
      const { sut, edit } = setUp();

      const edited = await sut.execute(
        edit({
          components: [
            { componentId: armour, materials: [{ materialId: steel }] },
          ],
        }),
      );

      expect(edited.components).toEqual([
        {
          componentId: armour,
          name: 'زره',
          materials: [{ materialId: steel, name: 'فولاد' }],
        },
      ]);
    });

    it('refuses an MI code another MI has', async () => {
      const { harness, sut, edit } = setUp();
      harness.mi('MI-200');

      expect(await errorOf(sut.execute(edit({ miCode: 'MI-200' })))).toEqual(
        MiCodeAlreadyExists.withMiCode(MiCode.fromString('MI-200')),
      );
    });
  });

  describe.each(['standard-bom', 'order', 'daily-bom'] as const)(
    'an MI referenced by a %s',
    (kind) => {
      it('refuses Management another MI code', async () => {
        const { harness, sut, mi, edit } = setUp();
        harness.inUse({ type: 'ManufacturingInstruction', id: mi.id }, kind);

        const refusal = await errorOf(
          sut.execute(
            edit({
              miCode: 'MI-200',
              applyToRelatedRecords: managementConfirmed,
            }),
          ),
        );

        expect(refusal).toBeInstanceOf(RecordHasDependents);
        expect((refusal as RecordHasDependents).reference).toEqual({
          type: 'ManufacturingInstruction',
          id: mi.id.asString(),
        });
        const stored = await harness.mis.get(mi.id);
        expect(stored.miCode().asString()).toBe('MI-100');
      });

      it('lets the System Admin correct its MI code, carried into the snapshots (issue #147)', async () => {
        const { harness, sut, mi, edit } = setUp();
        harness.inUse({ type: 'ManufacturingInstruction', id: mi.id }, kind);

        const edited = await sut.execute(
          edit({
            miCode: 'MI-200',
            applyToRelatedRecords: systemAdminConfirmed,
          }),
        );

        expect(edited.miCode).toBe('MI-200');
        expect(harness.corrections.propagated).toEqual([
          {
            reference: {
              type: 'ManufacturingInstruction',
              id: mi.id.asString(),
            },
            correction: { name: 'MI-200' },
          },
        ]);
      });
    },
  );

  describe('an MI in use', () => {
    it('refuses Management another product', async () => {
      const { harness, sut, edit } = inUse();

      expect(
        await errorOf(
          sut.execute(
            edit({
              productId: harness.otherProductId,
              applyToRelatedRecords: managementConfirmed,
            }),
          ),
        ),
      ).toBeInstanceOf(RecordHasDependents);
    });

    it('refuses Management an unknown product as the record in use, before the product’s own 400', async () => {
      const { sut, edit } = inUse();

      expect(
        await errorOf(sut.execute(edit({ productId: Identity.new() }))),
      ).toBeInstanceOf(RecordHasDependents);
    });

    it('lets the System Admin correct its product, re-snapshotted and carried into the snapshots whole (issue #147)', async () => {
      const { harness, sut, mi, edit } = inUse();

      const edited = await sut.execute(
        edit({
          productId: harness.otherProductId,
          applyToRelatedRecords: systemAdminConfirmed,
        }),
      );

      expect(edited).toMatchObject({
        productId: harness.otherProductId.asString(),
        productName: 'کابل افشان',
        productCode: 'P-2',
      });
      expect(harness.corrections.propagated).toEqual([
        {
          reference: { type: 'ManufacturingInstruction', id: mi.id.asString() },
          correction: {
            product: {
              id: harness.otherProductId.asString(),
              name: 'کابل افشان',
              code: 'P-2',
            },
          },
        },
      ]);
    });

    it('refuses the System Admin an unknown product as the request’s own 400, changing nothing', async () => {
      const { harness, sut, mi, edit } = inUse();
      const unknown = Identity.new();

      expect(
        await errorOf(
          sut.execute(
            edit({
              productId: unknown,
              applyToRelatedRecords: systemAdminConfirmed,
            }),
          ),
        ),
      ).toEqual(
        ManufacturingInstructionProductNotFound.withId(unknown.asString()),
      );
      const stored = await harness.mis.get(mi.id);
      expect(stored.product().productId()).toEqual(harness.productId);
      expect(harness.corrections.propagated).toEqual([]);
    });

    it('refuses the System Admin an MI code another MI has, changing and carrying nothing', async () => {
      const { harness, sut, mi, edit } = inUse();
      harness.mi('MI-200');

      expect(
        await errorOf(
          sut.execute(
            edit({
              miCode: 'MI-200',
              applyToRelatedRecords: systemAdminConfirmed,
            }),
          ),
        ),
      ).toEqual(MiCodeAlreadyExists.withMiCode(MiCode.fromString('MI-200')));
      const stored = await harness.mis.get(mi.id);
      expect(stored.miCode().asString()).toBe('MI-100');
      expect(harness.corrections.propagated).toEqual([]);
    });

    it('lets any writer reorder its components, carried into the snapshots and audited as one componentOrder line', async () => {
      const { harness, sut, mi, edit } = inUse();
      const [conductorLine, sheathLine] = asItIs();

      const edited = await sut.execute(
        edit({ components: [sheathLine, conductorLine] }),
      );

      expect(edited.components.map((c) => c.componentId)).toEqual([
        sheath,
        conductor,
      ]);
      expect(harness.orders.propagated).toEqual([
        {
          reference: { type: 'ManufacturingInstruction', id: mi.id.asString() },
          orderedComponentIds: [sheath, conductor],
        },
      ]);
      expect(harness.mis.dispatchedEvents()).toEqual([
        new ManufacturingInstructionEdited(
          mi.id.asString(),
          'MI-100',
          [
            {
              field: 'componentOrder',
              previousValue: 'هادی، روکش',
              newValue: 'روکش، هادی',
            },
          ],
          null,
        ),
      ]);
    });

    it('refuses Management another standard length', async () => {
      const { sut, edit } = inUse();

      expect(
        await errorOf(
          sut.execute(
            edit({
              standardLength: 310,
              applyToRelatedRecords: managementConfirmed,
            }),
          ),
        ),
      ).toBeInstanceOf(RecordHasDependents);
    });

    it('lets the System Admin correct its standard length, carried into the daily BOMs', async () => {
      const { harness, sut, mi, edit } = inUse();

      const edited = await sut.execute(
        edit({
          standardLength: 310,
          applyToRelatedRecords: systemAdminConfirmed,
        }),
      );

      expect(edited.standardLength).toBe(310);
      expect(harness.corrections.propagated).toEqual([
        {
          reference: { type: 'ManufacturingInstruction', id: mi.id.asString() },
          correction: { standardLength: 310 },
        },
      ]);
    });

    it('refuses the System Admin’s correction without confirmation', async () => {
      const { sut, edit } = inUse();

      expect(
        await errorOf(sut.execute(edit({ standardLength: 310 }))),
      ).toBeInstanceOf(RecordHasDependents);
    });

    it('refuses Management a removal', async () => {
      const { sut, edit } = inUse();

      expect(
        await errorOf(
          sut.execute(
            edit({
              components: [asItIs()[0]],
              applyToRelatedRecords: managementConfirmed,
            }),
          ),
        ),
      ).toBeInstanceOf(RecordHasDependents);
    });

    it('lets the System Admin remove a component and a material, carried into the snapshots as removals (issue #147)', async () => {
      const { harness, sut, mi, edit } = inUse();

      const edited = await sut.execute(
        edit({
          components: [
            { componentId: conductor, materials: [{ materialId: copper }] },
          ],
          applyToRelatedRecords: systemAdminConfirmed,
        }),
      );

      expect(edited.components).toEqual([
        {
          componentId: conductor,
          name: 'هادی',
          materials: [{ materialId: copper, name: 'مسی' }],
        },
      ]);
      expect(harness.changes.propagated).toEqual([
        {
          reference: { type: 'ManufacturingInstruction', id: mi.id.asString() },
          change: {
            added: [],
            replacedComponents: [],
            replacedMaterials: [],
            removedComponents: [{ componentId: sheath }],
            removedMaterials: [{ componentId: conductor, materialId: tin }],
            finalComposition: [
              { componentId: conductor, materialIds: [copper] },
            ],
          },
        },
      ]);
    });

    it('lets the System Admin correct MI code, product, standard length and composition in one edit, audited as one', async () => {
      const { harness, sut, edit } = inUse();

      await sut.execute(
        edit({
          miCode: 'MI-200',
          standardLength: 310,
          productId: harness.otherProductId,
          components: [asItIs()[0]],
          applyToRelatedRecords: systemAdminConfirmed,
        }),
      );

      expect(harness.corrections.propagated.map((p) => p.correction)).toEqual([
        {
          name: 'MI-200',
          standardLength: 310,
          product: {
            id: harness.otherProductId.asString(),
            name: 'کابل افشان',
            code: 'P-2',
          },
        },
      ]);
      expect(harness.changes.propagated).toHaveLength(1);
      expect(harness.mis.dispatchedEvents()).toHaveLength(1);
    });

    it.each([
      [
        'no component',
        [],
        ManufacturingInstructionMustHaveAtLeastOneComponent.create(),
      ],
      [
        'a component with no material',
        [{ componentId: sheath, materials: [] }],
        ManufacturingInstructionComponentMustHaveAtLeastOneMaterial.forComponent(
          sheath,
        ),
      ],
    ])(
      'refuses the System Admin %s as the request’s own 400, before anything is written',
      async (_, components, expected) => {
        const { harness, sut, edit } = inUse();

        expect(
          await errorOf(
            sut.execute(
              edit({ components, applyToRelatedRecords: systemAdminConfirmed }),
            ),
          ),
        ).toEqual(expected);
        expect(harness.mis.dispatchedEvents()).toEqual([]);
        expect(harness.changes.propagated).toEqual([]);
      },
    );

    it('refuses Management an addition', async () => {
      const { sut, edit } = inUse();
      const [conductorLine, sheathLine] = asItIs();

      expect(
        await errorOf(
          sut.execute(
            edit({
              components: [
                conductorLine,
                {
                  ...sheathLine,
                  materials: [{ materialId: pvc }, { materialId: steel }],
                },
              ],
            }),
          ),
        ),
      ).toBeInstanceOf(RecordHasDependents);
    });

    it('refuses a replacement of a line it does not hold as the request’s own 400, before any 409', async () => {
      const { sut, edit } = inUse();

      expect(
        await errorOf(
          sut.execute(
            edit({
              components: [
                {
                  componentId: armour,
                  replacesComponentId: steel,
                  materials: [{ materialId: steel }],
                },
              ],
              applyToRelatedRecords: systemAdminConfirmed,
            }),
          ),
        ),
      ).toEqual(
        ManufacturingInstructionCompositionEntryNotFound.forComponent(steel),
      );
    });
  });

  describe('the System Admin’s correction of the composition of an MI with standard BOMs', () => {
    it('adds a material weighed for every standard BOM, carried into them with those weights', async () => {
      const { harness, sut, mi, edit, first, second } = withStandardBoms();

      const edited = await sut.execute(
        edit({
          components: addingAluminium(),
          standardWeights: [
            {
              standardBomId: first.id.asString(),
              componentId: conductor,
              materialId: aluminium,
              weight: 7,
            },
            {
              standardBomId: second.id.asString(),
              componentId: conductor,
              materialId: aluminium,
              weight: 8,
            },
          ],
          applyToRelatedRecords: systemAdminConfirmed,
        }),
      );

      expect(edited.components[0].materials.map((m) => m.name)).toEqual([
        'مسی',
        'قلع',
        'آلومینیوم',
      ]);
      expect(harness.changes.propagated).toHaveLength(1);
      expect(harness.changes.propagated[0].reference).toEqual({
        type: 'ManufacturingInstruction',
        id: mi.id.asString(),
      });
      expect(harness.changes.propagated[0].change.added).toEqual([
        expect.objectContaining({
          componentId: conductor,
          materialId: aluminium,
          standardWeights: [
            { standardBomId: first.id.asString(), weight: 7 },
            { standardBomId: second.id.asString(), weight: 8 },
          ],
        }),
      ]);
    });

    it('refuses an added material lacking a weight for one standard BOM, naming it by its registration, changing nothing', async () => {
      const { harness, sut, mi, edit, first, second } = withStandardBoms();

      const refusal = await errorOf(
        sut.execute(
          edit({
            components: addingAluminium(),
            standardWeights: [
              {
                standardBomId: first.id.asString(),
                componentId: conductor,
                materialId: aluminium,
                weight: 7,
              },
            ],
            applyToRelatedRecords: systemAdminConfirmed,
          }),
        ),
      );

      expect(refusal).toBeInstanceOf(StandardWeightRequired);
      expect((refusal as StandardWeightRequired).missing).toEqual([
        {
          standardBomId: second.id.asString(),
          registeredAt: '2026-11-02T08:00:00.000Z',
          componentName: 'هادی',
          materialName: 'آلومینیوم',
        },
      ]);
      const stored = await harness.mis.get(mi.id);
      expect(stored.components()[0].materials()).toHaveLength(2);
      expect(harness.changes.propagated).toEqual([]);
    });

    it('replaces a material in place, its weights kept by the propagators', async () => {
      const { harness, sut, edit } = withStandardBoms();
      const [conductorLine, sheathLine] = asItIs();

      await sut.execute(
        edit({
          components: [
            {
              ...conductorLine,
              materials: [
                { materialId: aluminium, replacesMaterialId: copper },
                { materialId: tin },
              ],
            },
            sheathLine,
          ],
          applyToRelatedRecords: systemAdminConfirmed,
        }),
      );

      expect(harness.changes.propagated[0].change.replacedMaterials).toEqual([
        {
          componentId: conductor,
          previousMaterialId: copper,
          materialId: aluminium,
          name: 'آلومینیوم',
        },
      ]);
    });
  });

  it('lets the System Admin add to an MI in use with no standard BOM, needing no weight', async () => {
    const { harness, sut, mi, edit } = setUp();
    harness.inUse({ type: 'ManufacturingInstruction', id: mi.id }, 'order');
    const [conductorLine, sheathLine] = asItIs();

    const edited = await sut.execute(
      edit({
        components: [
          conductorLine,
          sheathLine,
          { componentId: armour, materials: [{ materialId: steel }] },
        ],
        applyToRelatedRecords: systemAdminConfirmed,
      }),
    );

    expect(edited.components).toHaveLength(3);
  });
});
