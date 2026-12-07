import { StandardBomWeights } from '@boms/application/service/standard-bom-weights';
import { InMemoryBomReportRepository } from '@boms/application/support/in-memory-bom-report-repository';
import { StubQueryBus } from '@boms/application/support/stub-query-bus';
import { ApprovalStatus } from '@boms/domain/value/approval-status';
import { EntityNotFound, Identity } from '@framework/domain';
import { GetStandardBomDetailQuery } from '@manufacturing-instructions/application/queries/get-standard-bom-detail/get-standard-bom-detail.query';
import { StandardBomDetail } from '@manufacturing-instructions/application/queries/get-standard-bom-detail/standard-bom-detail.read-model';
import { QueryBus } from '@nestjs/cqrs';

import { GetBomWeightDifferencesHandler } from './get-bom-weight-differences.handler';
import { GetBomWeightDifferencesQuery } from './get-bom-weight-differences.query';

type Composition = Array<{
  id: string;
  name: string;
  materials: Array<{ id: string; name: string; weight: number }>;
}>;

function standardBom(
  miCode: string,
  components: Composition,
): StandardBomDetail {
  return new StandardBomDetail(
    `std-${miCode}`,
    `mi-${miCode}`,
    components.map((component) => ({
      componentId: component.id,
      name: component.name,
      materials: component.materials.map((material) => ({
        materialId: material.id,
        name: material.name,
        weight: material.weight,
      })),
    })),
    0,
  );
}

function harness(
  daily: Composition,
  standard: Composition,
  standardBomId: string | null = 'std-1001',
): {
  bomId: Identity;
  queryBus: StubQueryBus;
  sut: GetBomWeightDifferencesHandler;
} {
  const bomId = Identity.new();
  const bomReportRepository = new InMemoryBomReportRepository();
  bomReportRepository.seedDetail({
    id: bomId.asString(),
    standardBomId,
    miCode: '1001',
    productName: 'Product 1',
    productCode: 'P-1',
    standardLength: 305,
    sampleLength: null,
    orderNumber: 'ORD-1',
    trackingNumber: 'TRK-1',
    registeredBy: 'نیکروش',
    registeredAt: new Date('2026-10-22T08:00:00.000Z'),
    description: null,
    approvalStatus: ApprovalStatus.Pending,
    reviewedBy: null,
    managementNote: null,
    editHistory: [],
    isLatestOfTrackingNumber: true,
    components: daily,
  });
  const queryBus = new StubQueryBus();
  queryBus.respondTo(
    GetStandardBomDetailQuery.name,
    standardBom('1001', standard),
  );
  const sut = new GetBomWeightDifferencesHandler(
    bomReportRepository,
    new StandardBomWeights(queryBus as unknown as QueryBus),
  );
  return { bomId, queryBus, sut };
}

describe('GetBomWeightDifferencesHandler', () => {
  it("measures every material line, in composition order, against the standard BOM's weight for the same component and material", async () => {
    const { bomId, sut } = harness(
      [
        {
          id: 'c-core',
          name: 'مغزی',
          materials: [
            { id: 'm-copper', name: 'مسی', weight: 3 },
            { id: 'm-pvc', name: 'پی وی سی', weight: 4 },
          ],
        },
        {
          id: 'c-sheath',
          name: 'روکش',
          materials: [{ id: 'm-pvc', name: 'پی وی سی', weight: 5 }],
        },
      ],
      [
        {
          id: 'c-sheath',
          name: 'روکش',
          materials: [{ id: 'm-pvc', name: 'پی وی سی', weight: 5 }],
        },
        {
          id: 'c-core',
          name: 'مغزی',
          materials: [
            { id: 'm-pvc', name: 'پی وی سی', weight: 6 },
            { id: 'm-copper', name: 'مسی', weight: 2 },
          ],
        },
      ],
    );

    const result = await sut.execute(new GetBomWeightDifferencesQuery(bomId));

    expect(result).toEqual({
      lines: [
        {
          componentId: 'c-core',
          componentName: 'مغزی',
          materialId: 'm-copper',
          materialName: 'مسی',
          actualWeight: 3,
          standardWeight: 2,
          difference: 1,
        },
        {
          componentId: 'c-core',
          componentName: 'مغزی',
          materialId: 'm-pvc',
          materialName: 'پی وی سی',
          actualWeight: 4,
          standardWeight: 6,
          difference: 2,
        },
        {
          componentId: 'c-sheath',
          componentName: 'روکش',
          materialId: 'm-pvc',
          materialName: 'پی وی سی',
          actualWeight: 5,
          standardWeight: 5,
          difference: 0,
        },
      ],
      standardBomId: 'std-1001',
    });
  });

  it('reads the standard BOM the daily BOM is pinned to', async () => {
    const { bomId, queryBus, sut } = harness([], []);

    const result = await sut.execute(new GetBomWeightDifferencesQuery(bomId));

    expect(queryBus.executedQueries).toEqual([
      new GetStandardBomDetailQuery('std-1001'),
    ]);
    expect(result.standardBomId).toBe('std-1001');
  });

  // ADR 0011: its MI has no standard BOM yet — nothing to compare it to.
  it('compares a daily BOM pinned to no standard BOM to nothing, reading none', async () => {
    const { bomId, queryBus, sut } = harness(
      [
        {
          id: 'c-core',
          name: 'مغزی',
          materials: [{ id: 'm-copper', name: 'مسی', weight: 6.3 }],
        },
      ],
      [],
      null,
    );

    const result = await sut.execute(new GetBomWeightDifferencesQuery(bomId));

    expect(result.standardBomId).toBeNull();
    expect(result.lines[0]).toMatchObject({
      actualWeight: 6.3,
      standardWeight: null,
      difference: null,
    });
    expect(queryBus.executedQueries).toEqual([]);
  });

  it('compares a line no longer on the standard BOM against a standard weight of 0', async () => {
    const { bomId, sut } = harness(
      [
        {
          id: 'c-core',
          name: 'مغزی',
          materials: [{ id: 'm-ghost', name: 'حذف شده', weight: 7 }],
        },
      ],
      [],
    );

    const result = await sut.execute(new GetBomWeightDifferencesQuery(bomId));

    expect(result.lines[0]).toMatchObject({ standardWeight: 0, difference: 7 });
  });

  // Asserted on the JSON the client receives: an exact float comparison is
  // what this test is about, and `toBeCloseTo` would pass the noisy value.
  it('reports a difference free of floating-point noise', async () => {
    const { bomId, sut } = harness(
      [
        {
          id: 'c-core',
          name: 'مغزی',
          materials: [{ id: 'm-copper', name: 'مسی', weight: 6.3 }],
        },
      ],
      [
        {
          id: 'c-core',
          name: 'مغزی',
          materials: [{ id: 'm-copper', name: 'مسی', weight: 6.1 }],
        },
      ],
    );

    const result = await sut.execute(new GetBomWeightDifferencesQuery(bomId));

    expect(JSON.stringify(result.lines[0].difference)).toBe('0.2');
  });

  it('rejects a daily BOM that does not exist', async () => {
    const { sut } = harness([], []);

    await expect(
      sut.execute(new GetBomWeightDifferencesQuery(Identity.new())),
    ).rejects.toBeInstanceOf(EntityNotFound);
  });
});
