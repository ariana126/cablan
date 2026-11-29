import {
  BomCompositionEntryNotFound,
  BomStandardBomNotFound,
} from '@boms/application/exceptions';
import { StubQueryBus } from '@boms/application/support/stub-query-bus';
import { EntityNotFound, Identity } from '@framework/domain';
import { GetManufacturingInstructionByMiCodeQuery } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction-by-mi-code/get-manufacturing-instruction-by-mi-code.query';
import { ManufacturingInstructionReadModel } from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import { QueryBus } from '@nestjs/cqrs';

import { BomCompositionFactory } from './bom-composition.factory';

function makeSut() {
  const queryBus = new StubQueryBus();
  const sut = new BomCompositionFactory(queryBus as unknown as QueryBus);
  return { sut, queryBus };
}

function standardBomWith(
  standardBomId: string,
  componentId: string,
  materialId: string,
): ManufacturingInstructionReadModel {
  return new ManufacturingInstructionReadModel(
    standardBomId,
    '1234',
    'Legrand',
    305,
    true,
    undefined,
    'product-1',
    'Product 1',
    [
      {
        id: componentId,
        name: 'Bolt',
        materials: [{ id: materialId, name: 'Steel Rod', weight: 150 }],
      },
    ],
    'P-1',
  );
}

describe('BomCompositionFactory', () => {
  it("clones the referenced component and material's id and name, attaching the given weight, alongside the resolved standard BOM id", async () => {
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

    expect(result.standardBomId.asString()).toBe(standardBomId);
    expect(result.brand).toBe('Legrand');
    expect(result.productName).toBe('Product 1');
    expect(result.miCode).toBe('1234');
    expect(result.productId).toBe('product-1');
    expect(result.standardLength).toBe(305);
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

  it('dispatches a GetManufacturingInstructionByMiCodeQuery for the given MI code', async () => {
    const { sut, queryBus } = makeSut();
    queryBus.respondTo(
      GetManufacturingInstructionByMiCodeQuery.name,
      standardBomWith(Identity.new().asString(), 'component-1', 'material-1'),
    );

    await sut.buildComposition('1234', [
      {
        componentId: 'component-1',
        materials: [{ materialId: 'material-1', weight: 150 }],
      },
    ]);

    expect(queryBus.executedQueries).toEqual([
      new GetManufacturingInstructionByMiCodeQuery('1234'),
    ]);
  });

  it('rejects a standard BOM MI code that does not resolve to an existing standard BOM', async () => {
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
    ).rejects.toBeInstanceOf(BomStandardBomNotFound);
  });

  it("rejects a componentId that isn't part of the standard BOM's current composition", async () => {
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

  it("lays the cloned components and materials out in the standard BOM's defined order, whatever order the caller sends them in", async () => {
    const { sut, queryBus } = makeSut();
    queryBus.respondTo(
      GetManufacturingInstructionByMiCodeQuery.name,
      new ManufacturingInstructionReadModel(
        Identity.new().asString(),
        '1234',
        'Legrand',
        305,
        true,
        undefined,
        'product-1',
        'Product 1',
        [
          {
            id: 'core',
            name: 'Core',
            materials: [
              { id: 'copper', name: 'Copper', weight: 2 },
              { id: 'tin', name: 'Tin', weight: 1 },
            ],
          },
          {
            id: 'sheath',
            name: 'Sheath',
            materials: [{ id: 'pvc', name: 'PVC', weight: 4 }],
          },
        ],
        'P-1',
      ),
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
});
