import { BomExportRecord } from '@boms/application/service/bom-report.repository';
import { ShiftWindowsResolver } from '@boms/application/service/shift-windows-resolver';
import { StandardBomWeights } from '@boms/application/service/standard-bom-weights';
import { InMemoryBomReportRepository } from '@boms/application/support/in-memory-bom-report-repository';
import {
  noShifts,
  SHIFTS,
  shiftsResolvedToWindows,
  WINDOWS,
} from '@boms/application/support/shift-filter.fixtures';
import { StubQueryBus } from '@boms/application/support/stub-query-bus';
import { ApprovalStatus } from '@boms/domain/value/approval-status';
import { EntityNotFound, Identity } from '@framework/domain';
import { GetStandardBomDetailQuery } from '@manufacturing-instructions/application/queries/get-standard-bom-detail/get-standard-bom-detail.query';
import { StandardBomDetail } from '@manufacturing-instructions/application/queries/get-standard-bom-detail/standard-bom-detail.read-model';
import { QueryBus } from '@nestjs/cqrs';

import { ExportBomsHandler } from './export-boms.handler';
import { ExportBomsQuery } from './export-boms.query';

// A standard BOM whose current materials weigh `weights`, one component each.
function standardBomWeighing(...weights: number[]): StandardBomDetail {
  return new StandardBomDetail(
    'std-1001',
    'mi-1001',
    weights.map((weight, index) => ({
      componentId: `component-${index}`,
      name: `Component ${index}`,
      materials: [{ materialId: `material-${index}`, name: 'Copper', weight }],
    })),
    weights.reduce((sum, weight) => sum + weight, 0),
  );
}

function exportRecord(
  overrides: Partial<BomExportRecord> = {},
): BomExportRecord {
  return {
    orderNumber: 'ORD-2001',
    trackingNumber: 'TRK-3001',
    registeredAt: new Date('2026-06-22T04:00:00.000Z'),
    registeredBy: 'Sina',
    standardBomId: 'std-1001',
    miCode: '1001',
    standardLength: 305,
    productName: 'Product 1',
    productCode: 'P-1',
    description: 'Quality check',
    approvalStatus: ApprovalStatus.Approved,
    reviewedBy: 'مصطفی',
    managementNote: 'وزن مس اصلاح شد',
    components: [
      {
        componentId: 'component-0',
        name: 'Bolt',
        materials: [
          { materialId: 'material-0', name: 'Steel Rod', weight: 0.4237 },
        ],
      },
    ],
    ...overrides,
  };
}

function handlerOver(
  bomReportRepository: InMemoryBomReportRepository,
  queryBus: StubQueryBus = standardBomsWeighing(0.4),
  shiftWindows: ShiftWindowsResolver = noShifts(),
): ExportBomsHandler {
  return new ExportBomsHandler(
    bomReportRepository,
    new StandardBomWeights(queryBus as unknown as QueryBus),
    shiftWindows,
  );
}

function standardBomsWeighing(...weights: number[]): StubQueryBus {
  const queryBus = new StubQueryBus();
  queryBus.respondTo(
    GetStandardBomDetailQuery.name,
    standardBomWeighing(...weights),
  );
  return queryBus;
}

describe('ExportBomsHandler', () => {
  it('passes the query’s filters through to the repository unchanged', async () => {
    const bomReportRepository = new InMemoryBomReportRepository();
    const sut = handlerOver(bomReportRepository);

    await sut.execute(
      new ExportBomsQuery({
        componentNames: [],
        approvalStatuses: [ApprovalStatus.Pending],
        reviewers: ['مصطفی'],
      }),
    );

    expect(bomReportRepository.lastExportFilters).toEqual({
      componentNames: [],
      approvalStatuses: ['pending'],
      reviewers: ['مصطفی'],
    });
  });

  it('maps every exported record to an export item, formatting registeredAt as an ISO string', async () => {
    const bomReportRepository = new InMemoryBomReportRepository();
    bomReportRepository.respondToExportWith([exportRecord()]);
    const sut = handlerOver(bomReportRepository);

    const result = await sut.execute(new ExportBomsQuery({}));

    expect(result).toEqual({
      items: [
        {
          orderNumber: 'ORD-2001',
          trackingNumber: 'TRK-3001',
          registeredAt: '2026-06-22T04:00:00.000Z',
          registeredBy: 'Sina',
          miCode: '1001',
          standardLength: 305,
          productName: 'Product 1',
          productCode: 'P-1',
          description: 'Quality check',
          approvalStatus: 'approved',
          reviewedBy: 'مصطفی',
          managementNote: 'وزن مس اصلاح شد',
          weightPerMeter: 0.4237,
          standardLengthWeight: 129.2285,
          differenceFromStandard: 7.2285,
          components: [
            {
              name: 'Bolt',
              materials: [{ name: 'Steel Rod', weight: 0.4237 }],
            },
          ],
        },
      ],
    });
  });

  it('weighs one metre as the sum of every material weight, across components', async () => {
    const bomReportRepository = new InMemoryBomReportRepository();
    bomReportRepository.respondToExportWith([
      exportRecord({
        standardLength: 100,
        components: [
          {
            componentId: 'component-0',
            name: 'Core',
            materials: [
              { materialId: 'material-0', name: 'Copper', weight: 0.1 },
              { materialId: 'aluminium', name: 'Aluminium', weight: 0.2 },
            ],
          },
          {
            componentId: 'jacket',
            name: 'Jacket',
            materials: [{ materialId: 'pvc', name: 'PVC', weight: 0.15 }],
          },
        ],
      }),
    ]);
    const sut = handlerOver(bomReportRepository, standardBomsWeighing(0.45));

    const result = await sut.execute(new ExportBomsQuery({}));

    // Exact, not `toBeCloseTo`: the sums must come out free of float noise.
    expect(result.items[0]).toMatchObject({
      weightPerMeter: 0.45,
      standardLengthWeight: 45,
      differenceFromStandard: 0,
    });
  });

  it('weighs an unmeasured line in neither the daily BOM nor its standard, exporting its weight as none (issue #136)', async () => {
    const bomReportRepository = new InMemoryBomReportRepository();
    bomReportRepository.respondToExportWith([
      exportRecord({
        standardLength: 100,
        components: [
          {
            componentId: 'component-0',
            name: 'Core',
            materials: [
              { materialId: 'material-0', name: 'Copper', weight: 0.1 },
            ],
          },
          {
            componentId: 'component-1',
            name: 'Coat',
            materials: [
              { materialId: 'material-1', name: 'Tin', weight: null },
            ],
          },
        ],
      }),
    ]);
    // The standard weighs Copper 0.1 and the newly added Tin 0.2.
    const sut = handlerOver(
      bomReportRepository,
      standardBomsWeighing(0.1, 0.2),
    );

    const result = await sut.execute(new ExportBomsQuery({}));

    expect(result.items[0]).toMatchObject({
      weightPerMeter: 0.1,
      standardLengthWeight: 10,
      differenceFromStandard: 0,
    });
    expect(result.items[0].components[1].materials[0]).toEqual({
      name: 'Tin',
      weight: null,
    });
  });

  it('weighs one metre without an unmeasured line (issue #136)', async () => {
    const bomReportRepository = new InMemoryBomReportRepository();
    bomReportRepository.respondToExportWith([
      exportRecord({
        standardLength: 100,
        components: [
          {
            componentId: 'component-0',
            name: 'Core',
            materials: [
              { materialId: 'material-0', name: 'Copper', weight: 0.1 },
              { materialId: 'tin', name: 'Tin', weight: null },
            ],
          },
        ],
      }),
    ]);
    const sut = handlerOver(bomReportRepository, standardBomsWeighing(0.1));

    const result = await sut.execute(new ExportBomsQuery({}));

    expect(result.items[0]).toMatchObject({
      weightPerMeter: 0.1,
      standardLengthWeight: 10,
    });
    expect(result.items[0].components[0].materials[1]).toEqual({
      name: 'Tin',
      weight: null,
    });
  });

  it('signs the difference negative when the daily BOM is lighter than its standard BOM', async () => {
    const bomReportRepository = new InMemoryBomReportRepository();
    bomReportRepository.respondToExportWith([exportRecord()]);
    const sut = handlerOver(
      bomReportRepository,
      standardBomsWeighing(0.3, 0.2),
    );

    const result = await sut.execute(new ExportBomsQuery({}));

    // 0.4237 × 305 − 0.5 × 305
    expect(result.items[0]).toMatchObject({ differenceFromStandard: -23.2715 });
  });

  it('leaves the difference empty when the standard BOM can no longer be found, rather than failing the export', async () => {
    const bomReportRepository = new InMemoryBomReportRepository();
    bomReportRepository.respondToExportWith([exportRecord()]);
    const queryBus = new StubQueryBus();
    queryBus.rejectWith(
      GetStandardBomDetailQuery.name,
      EntityNotFound.withId(Identity.fromString('1001')),
    );
    const sut = handlerOver(bomReportRepository, queryBus);

    const result = await sut.execute(new ExportBomsQuery({}));

    expect(result.items[0]).toMatchObject({
      weightPerMeter: 0.4237,
      standardLengthWeight: 129.2285,
      differenceFromStandard: null,
    });
  });

  it('lets any other failure to read the standard BOM fail the export', async () => {
    const bomReportRepository = new InMemoryBomReportRepository();
    bomReportRepository.respondToExportWith([exportRecord()]);
    const queryBus = new StubQueryBus();
    queryBus.rejectWith(
      GetStandardBomDetailQuery.name,
      new Error('connection lost'),
    );
    const sut = handlerOver(bomReportRepository, queryBus);

    await expect(sut.execute(new ExportBomsQuery({}))).rejects.toThrow(
      'connection lost',
    );
  });

  it('reads each distinct standard BOM once', async () => {
    const bomReportRepository = new InMemoryBomReportRepository();
    bomReportRepository.respondToExportWith([
      exportRecord({ standardBomId: 'std-1001' }),
      exportRecord({ standardBomId: 'std-1001' }),
      exportRecord({ standardBomId: 'std-1002' }),
    ]);
    const queryBus = standardBomsWeighing(0.4);
    const sut = handlerOver(bomReportRepository, queryBus);

    await sut.execute(new ExportBomsQuery({}));

    expect(queryBus.executedQueries).toEqual([
      new GetStandardBomDetailQuery('std-1001'),
      new GetStandardBomDetailQuery('std-1002'),
    ]);
  });

  // Review focus 5 (ADR 0011): a daily BOM whose MI has no standard BOM yet
  // has no difference — the grid writes «-» — and never fails the export.
  it('leaves the difference empty for a daily BOM pinned to no standard BOM, reading none', async () => {
    const bomReportRepository = new InMemoryBomReportRepository();
    bomReportRepository.respondToExportWith([
      exportRecord({ standardBomId: null }),
    ]);
    const queryBus = standardBomsWeighing(0.4);
    const sut = handlerOver(bomReportRepository, queryBus);

    const result = await sut.execute(new ExportBomsQuery({}));

    expect(result.items[0]).toMatchObject({
      weightPerMeter: 0.4237,
      standardLengthWeight: 129.2285,
      differenceFromStandard: null,
    });
    expect(queryBus.executedQueries).toEqual([]);
  });

  it('carries a null description through unchanged', async () => {
    const bomReportRepository = new InMemoryBomReportRepository();
    bomReportRepository.respondToExportWith([
      exportRecord({
        description: null,
        approvalStatus: ApprovalStatus.Pending,
        reviewedBy: null,
        managementNote: null,
      }),
    ]);
    const sut = handlerOver(bomReportRepository);

    const result = await sut.execute(new ExportBomsQuery({}));

    expect(result.items[0].description).toBeNull();
  });

  it("passes an reviewer filter's '' (no reviewer) through to the repository untouched", async () => {
    const bomReportRepository = new InMemoryBomReportRepository();
    const sut = handlerOver(bomReportRepository);

    await sut.execute(new ExportBomsQuery({ reviewers: [''] }));

    expect(bomReportRepository.lastExportFilters).toEqual({ reviewers: [''] });
  });

  it('exports no BOMs when none match', async () => {
    const bomReportRepository = new InMemoryBomReportRepository();
    const sut = handlerOver(bomReportRepository);

    const result = await sut.execute(new ExportBomsQuery({}));

    expect(result).toEqual({ items: [] });
  });

  it('exports from within the stretches of the shifts asked for', async () => {
    const bomReportRepository = new InMemoryBomReportRepository();
    const sut = handlerOver(
      bomReportRepository,
      standardBomsWeighing(0.4),
      shiftsResolvedToWindows(),
    );

    await sut.execute(new ExportBomsQuery({ shifts: SHIFTS }));

    expect(bomReportRepository.lastExportFilters).toEqual({
      shifts: SHIFTS,
      registeredInWindows: WINDOWS,
    });
  });
});
