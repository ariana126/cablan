import {
  BomCompositionEntryNotFound,
  BomManufacturingInstructionNotFound,
} from '@boms/application/exceptions';
import { StubQueryBus } from '@boms/application/support/stub-query-bus';
import { BomComponentLine } from '@boms/domain/value/bom-component-line.vo';
import { BomMaterialLine } from '@boms/domain/value/bom-material-line.vo';
import { MiClone } from '@boms/domain/value/mi-clone';
import { Weight } from '@boms/domain/value/weight.vo';
import { EntityNotFound, Identity } from '@framework/domain';
import { GetManufacturingInstructionByMiCodeQuery } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction-by-mi-code/get-manufacturing-instruction-by-mi-code.query';
import {
  ManufacturingInstructionReadModel,
  MiComponentItem,
  MiMaterialItem,
} from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import { QueryBus } from '@nestjs/cqrs';

import { BomCompositionFactory } from './bom-composition.factory';

/** Issue #147: MI-1 after the System Admin removed lines: Core (Copper). */
function miAfterRemoval() {
  return miWith([
    new MiComponentItem('core', 'Core', [
      new MiMaterialItem('copper', 'Copper'),
    ]),
  ]);
}

/** What a daily BOM of it registered before holds: Core (Copper, Tin), Sheath (PVC). */
function held(manufacturingInstructionId = 'mi-1') {
  return {
    manufacturingInstructionId: Identity.fromString(manufacturingInstructionId),
    components: [
      BomComponentLine.of(Identity.fromString('core'), 'Core', [
        BomMaterialLine.of(
          Identity.fromString('copper'),
          'Copper',
          Weight.ofGrams(2),
        ),
        BomMaterialLine.of(
          Identity.fromString('tin'),
          'Tin',
          Weight.ofGrams(1),
        ),
      ]),
      BomComponentLine.of(Identity.fromString('sheath'), 'Sheath', [
        BomMaterialLine.of(
          Identity.fromString('pvc'),
          'PVC',
          Weight.ofGrams(4),
        ),
      ]),
    ],
  };
}

function makeSut() {
  const queryBus = new StubQueryBus();
  const sut = new BomCompositionFactory(queryBus as unknown as QueryBus);
  return { sut, queryBus };
}

function miWith(
  components: MiComponentItem[],
  currentStandardBomId: string | null = 'standard-bom-1',
): ManufacturingInstructionReadModel {
  return new ManufacturingInstructionReadModel(
    'mi-1',
    '1234',
    305,
    'product-1',
    'Product 1',
    'P-1',
    components,
    currentStandardBomId === null ? 0 : 1,
    currentStandardBomId,
    '2026-11-01T08:00:00.000Z',
    '2026-11-01T08:00:00.000Z',
  );
}

function standardBomWith(
  currentStandardBomId: string | null,
  componentId: string,
  materialId: string,
): ManufacturingInstructionReadModel {
  return miWith(
    [
      new MiComponentItem(componentId, 'Bolt', [
        new MiMaterialItem(materialId, 'Steel Rod'),
      ]),
    ],
    currentStandardBomId,
  );
}

describe('BomCompositionFactory', () => {
  // Review: a standard BOM registered (its MI held FOR UPDATE) while a
  // daily BOM is pinned either commits first and is read as current, or
  // waits and late-pins the daily BOM — never neither.
  it('reads the MI held FOR SHARE, for the caller’s unit of work', async () => {
    const { sut, queryBus } = makeSut();
    queryBus.respondTo(
      GetManufacturingInstructionByMiCodeQuery.name,
      standardBomWith('standard-bom-1', 'component-1', 'material-1'),
    );

    await sut.buildComposition('1234', [
      {
        componentId: 'component-1',
        materials: [{ materialId: 'material-1', weight: 200 }],
      },
    ]);

    expect(queryBus.executedQueries).toEqual([
      new GetManufacturingInstructionByMiCodeQuery('1234', true),
    ]);
  });

  it("clones the MI's component and material id and name, attaching the given weight, alongside the MI and its current standard BOM", async () => {
    const { sut, queryBus } = makeSut();
    const standardBomId = Identity.new().asString();
    queryBus.respondTo(
      GetManufacturingInstructionByMiCodeQuery.name,
      standardBomWith(standardBomId, 'component-1', 'material-1'),
    );

    const result = await sut.buildComposition('1234', [
      {
        componentId: 'component-1',
        materials: [{ materialId: 'material-1', weight: 200 }],
      },
    ]);

    expect(result.currentStandardBomId?.asString()).toBe(standardBomId);
    expect(result.mi).toEqual(
      MiClone.of({
        manufacturingInstructionId: Identity.fromString('mi-1'),
        miCode: '1234',
        productName: 'Product 1',
        productCode: 'P-1',
        standardLength: 305,
      }),
    );
    expect(result.productId).toBe('product-1');
    expect(result.componentLines).toHaveLength(1);
    expect(result.componentLines[0].componentId().asString()).toBe(
      'component-1',
    );
    expect(result.componentLines[0].name()).toBe('Bolt');
    expect(result.componentLines[0].materials()).toHaveLength(1);
    expect(
      result.componentLines[0].materials()[0].materialId().asString(),
    ).toBe('material-1');
    expect(result.componentLines[0].materials()[0].name()).toBe('Steel Rod');
    expect(result.componentLines[0].materials()[0].grams()).toBe(200);
  });

  it('clones a line given no weight as unmeasured, for the daily BOM to judge (issue #136)', async () => {
    const { sut, queryBus } = makeSut();
    queryBus.respondTo(
      GetManufacturingInstructionByMiCodeQuery.name,
      standardBomWith(Identity.new().asString(), 'component-1', 'material-1'),
    );

    const result = await sut.buildComposition('1234', [
      {
        componentId: 'component-1',
        materials: [{ materialId: 'material-1', weight: null }],
      },
    ]);

    expect(result.componentLines[0].materials()[0].weight()).toBeNull();
  });

  it('clones an MI without a standard BOM, leaving the daily BOM to wait for one', async () => {
    const { sut, queryBus } = makeSut();
    queryBus.respondTo(
      GetManufacturingInstructionByMiCodeQuery.name,
      standardBomWith(null, 'component-1', 'material-1'),
    );

    const result = await sut.buildComposition('1234', [
      {
        componentId: 'component-1',
        materials: [{ materialId: 'material-1', weight: 150 }],
      },
    ]);

    expect(result.currentStandardBomId).toBeNull();
    expect(result.componentLines).toHaveLength(1);
  });

  it('rejects an MI code that does not resolve to an existing MI', async () => {
    const { sut, queryBus } = makeSut();
    queryBus.rejectWith(
      GetManufacturingInstructionByMiCodeQuery.name,
      EntityNotFound.withId(Identity.new()),
    );

    await expect(
      sut.buildComposition('unknown-mi-code', [
        {
          componentId: 'component-1',
          materials: [{ materialId: 'material-1', weight: 150 }],
        },
      ]),
    ).rejects.toBeInstanceOf(BomManufacturingInstructionNotFound);
  });

  it("rejects a componentId that isn't part of the MI's composition", async () => {
    const { sut, queryBus } = makeSut();
    queryBus.respondTo(
      GetManufacturingInstructionByMiCodeQuery.name,
      standardBomWith(Identity.new().asString(), 'component-1', 'material-1'),
    );

    await expect(
      sut.buildComposition('1234', [
        {
          componentId: 'unknown-component',
          materials: [{ materialId: 'material-1', weight: 150 }],
        },
      ]),
    ).rejects.toBeInstanceOf(BomCompositionEntryNotFound);
  });

  it("rejects a materialId that isn't part of the referenced component's current materials", async () => {
    const { sut, queryBus } = makeSut();
    queryBus.respondTo(
      GetManufacturingInstructionByMiCodeQuery.name,
      standardBomWith(Identity.new().asString(), 'component-1', 'material-1'),
    );

    await expect(
      sut.buildComposition('1234', [
        {
          componentId: 'component-1',
          materials: [{ materialId: 'unknown-material', weight: 150 }],
        },
      ]),
    ).rejects.toBeInstanceOf(BomCompositionEntryNotFound);
  });

  it("lays the cloned components and materials out in the MI's order, whatever order the caller sends them in", async () => {
    const { sut, queryBus } = makeSut();
    queryBus.respondTo(
      GetManufacturingInstructionByMiCodeQuery.name,
      miWith([
        new MiComponentItem('core', 'Core', [
          new MiMaterialItem('copper', 'Copper'),
          new MiMaterialItem('tin', 'Tin'),
        ]),
        new MiComponentItem('sheath', 'Sheath', [
          new MiMaterialItem('pvc', 'PVC'),
        ]),
      ]),
    );

    const result = await sut.buildComposition('1234', [
      {
        componentId: 'sheath',
        materials: [{ materialId: 'pvc', weight: 4 }],
      },
      {
        componentId: 'core',
        materials: [
          { materialId: 'tin', weight: 1 },
          { materialId: 'copper', weight: 2 },
        ],
      },
    ]);

    expect(
      result.componentLines.map((line) => ({
        component: line.name(),
        materials: line.materials().map((material) => material.name()),
      })),
    ).toEqual([
      { component: 'Core', materials: ['Copper', 'Tin'] },
      { component: 'Sheath', materials: ['PVC'] },
    ]);
  });

  // Issue #147: a line the System Admin removed from the MI stays on the
  // daily BOMs registered before, with its weight — so editing one of them
  // keeps it editable rather than refusing it as unknown to the MI.
  describe('an edit of a daily BOM holding lines its MI no longer has (issue #147)', () => {
    const everyLineReweighed = [
      {
        componentId: 'sheath',
        materials: [{ materialId: 'pvc', weight: 5 }],
      },
      {
        componentId: 'core',
        materials: [
          { materialId: 'tin', weight: 3 },
          { materialId: 'copper', weight: 6 },
        ],
      },
    ];

    it('keeps them with their stored names and the weights given, after the lines the MI has', async () => {
      const { sut, queryBus } = makeSut();
      queryBus.respondTo(
        GetManufacturingInstructionByMiCodeQuery.name,
        miAfterRemoval(),
      );

      const result = await sut.buildEditedComposition(
        '1234',
        everyLineReweighed,
        held(),
      );

      expect(
        result.componentLines.map((line) => ({
          component: line.name(),
          materials: line
            .materials()
            .map((material) => [material.name(), material.grams()]),
        })),
      ).toEqual([
        {
          component: 'Core',
          materials: [
            ['Copper', 6],
            ['Tin', 3],
          ],
        },
        { component: 'Sheath', materials: [['PVC', 5]] },
      ]);
    });

    it('still refuses a line neither the MI nor the daily BOM holds', async () => {
      const { sut, queryBus } = makeSut();
      queryBus.respondTo(
        GetManufacturingInstructionByMiCodeQuery.name,
        miAfterRemoval(),
      );

      await expect(
        sut.buildEditedComposition(
          '1234',
          [
            {
              componentId: 'core',
              materials: [{ materialId: 'zinc', weight: 1 }],
            },
          ],
          held(),
        ),
      ).rejects.toBeInstanceOf(BomCompositionEntryNotFound);
    });

    it('keeps nothing of them when the edit moves the daily BOM to another MI', async () => {
      const { sut, queryBus } = makeSut();
      queryBus.respondTo(
        GetManufacturingInstructionByMiCodeQuery.name,
        miAfterRemoval(),
      );

      await expect(
        sut.buildEditedComposition(
          '1234',
          everyLineReweighed,
          held('another-mi'),
        ),
      ).rejects.toBeInstanceOf(BomCompositionEntryNotFound);
    });
  });
});
