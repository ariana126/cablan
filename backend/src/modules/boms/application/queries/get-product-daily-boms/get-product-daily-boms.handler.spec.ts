import {
  BomDashboardFilters,
  BomDashboardRepository,
  ProductDailyBomRecord,
} from '@boms/application/service/bom-dashboard.repository';
import { StandardBomWeights } from '@boms/application/service/standard-bom-weights';
import {
  noShifts,
  SHIFTS,
  shiftsResolvedToWindows,
  WINDOWS,
} from '@boms/application/support/shift-filter.fixtures';
import { StubQueryBus } from '@boms/application/support/stub-query-bus';
import { ApprovalStatus } from '@boms/domain/value/approval-status';
import { BomEditRecord } from '@boms/domain/value/bom-edit-record.vo';
import { Identity } from '@framework/domain';
import { GetStandardBomDetailQuery } from '@manufacturing-instructions/application/queries/get-standard-bom-detail/get-standard-bom-detail.query';
import { StandardBomDetail } from '@manufacturing-instructions/application/queries/get-standard-bom-detail/standard-bom-detail.read-model';
import { QueryBus } from '@nestjs/cqrs';

import { GetProductDailyBomsHandler } from './get-product-daily-boms.handler';
import { GetProductDailyBomsQuery } from './get-product-daily-boms.query';

// A correction made at 1403/06/15 10:00 in Tehran (UTC+03:30).
const CORRECTION = BomEditRecord.of(
  'نیکروش',
  new Date('2024-09-05T06:30:00.000Z'),
  'خطای ترازو',
  ['شماره ردیابی از TRK-1 به TRK-2 تغییر کرد'],
);
const CORRECTION_READ_MODEL = {
  editedBy: 'نیکروش',
  editedAt: '2024-09-05T06:30:00.000Z',
  reason: 'خطای ترازو',
  heading:
    'کاربر نیکروش در 1403/06/15 ساعت 10:00 به علت خطای ترازو تغییرات زیر را انجام داد',
  changes: ['شماره ردیابی از TRK-1 به TRK-2 تغییر کرد'],
};

class InMemoryBomDashboardRepository extends BomDashboardRepository {
  public lastProductId: Identity | undefined;
  public lastFilters: BomDashboardFilters | undefined;
  private recordsByProduct: Map<string, ProductDailyBomRecord[]> = new Map();

  respondToProductDailyBoms(
    productId: Identity,
    records: ProductDailyBomRecord[],
  ): void {
    this.recordsByProduct.set(productId.asString(), records);
  }

  listDashboardProducts(): Promise<never[]> {
    return Promise.resolve([]);
  }

  listProductDailyBoms(
    productId: Identity,
    filters: BomDashboardFilters,
  ): Promise<ProductDailyBomRecord[]> {
    this.lastProductId = productId;
    this.lastFilters = filters;
    return Promise.resolve(
      this.recordsByProduct.get(productId.asString()) ?? [],
    );
  }
}

function standardBomDetailFor(
  miCode: string,
  rows: Array<{
    componentId: string;
    componentName: string;
    materialId: string;
    materialName: string;
    weight: number;
  }>,
): StandardBomDetail {
  return new StandardBomDetail(
    `std-${miCode}`,
    `mi-${miCode}`,
    rows.map((row) => ({
      componentId: row.componentId,
      name: row.componentName,
      materials: [
        {
          materialId: row.materialId,
          name: row.materialName,
          weight: row.weight,
        },
      ],
    })),
    rows.reduce((sum, row) => sum + row.weight, 0),
  );
}

// One daily BOM against standard BOM 2002, a material line per entry.
async function dailyBomWith(
  lines: Array<{ actualWeight: number | null; standardWeight: number }>,
) {
  const productId = Identity.new();
  const dashboardRepository = new InMemoryBomDashboardRepository();
  dashboardRepository.respondToProductDailyBoms(productId, [
    {
      id: 'bom-1',
      orderNumber: 'ORD-1',
      trackingNumber: 'TRK-1',
      registeredAt: new Date('2026-06-22T04:00:00.000Z'),
      registeredBy: 'نیکروش',
      description: null,
      standardBomId: 'std-2002',
      miCode: '2002',
      sampleLength: null,
      approvalStatus: ApprovalStatus.Pending,
      reviewedBy: null,
      managementNote: null,
      editHistory: [],
      materials: lines.map((line, index) => ({
        componentId: 'c1',
        componentName: 'Core',
        materialId: `m${index}`,
        materialName: `Material ${index}`,
        actualWeight: line.actualWeight,
      })),
    },
  ]);
  const queryBus = new StubQueryBus();
  queryBus.respondTo(
    GetStandardBomDetailQuery.name,
    standardBomDetailFor(
      '2002',
      lines.map((line, index) => ({
        componentId: 'c1',
        componentName: 'Core',
        materialId: `m${index}`,
        materialName: `Material ${index}`,
        weight: line.standardWeight,
      })),
    ),
  );
  const sut = new GetProductDailyBomsHandler(
    dashboardRepository,
    new StandardBomWeights(queryBus as unknown as QueryBus),
    noShifts(),
  );

  const [bom] = await sut.execute(new GetProductDailyBomsQuery(productId, {}));
  return bom;
}

// One daily BOM of MI 1001, pinned to `standardBomId` or to nothing.
function unpinnedOrPinnedBom(
  id: string,
  standardBomId: string | null,
  registeredAt: string,
): ProductDailyBomRecord {
  return {
    id,
    orderNumber: 'ORD-1',
    trackingNumber: `TRK-${id}`,
    registeredAt: new Date(registeredAt),
    registeredBy: 'نیکروش',
    description: null,
    standardBomId,
    miCode: '1001',
    sampleLength: null,
    approvalStatus: ApprovalStatus.Pending,
    reviewedBy: null,
    managementNote: null,
    editHistory: [],
    materials: [
      {
        componentId: 'c1',
        componentName: 'Core',
        materialId: 'm1',
        materialName: 'Copper',
        actualWeight: 12,
      },
    ],
  };
}

describe('GetProductDailyBomsHandler', () => {
  it("looks up the standard BOM's composition for each daily BOM, joining the standard weight by componentId+materialId and computing the score", async () => {
    const productId = Identity.new();
    const dashboardRepository = new InMemoryBomDashboardRepository();
    dashboardRepository.respondToProductDailyBoms(productId, [
      {
        id: 'bom-1',
        orderNumber: 'ORD-2001',
        trackingNumber: 'TRK-3001',
        registeredAt: new Date('2026-06-22T04:00:00.000Z'),
        registeredBy: 'نیکروش',
        description: 'Initial quality check',
        standardBomId: 'std-1001',
        miCode: '1001',
        sampleLength: 50,
        approvalStatus: ApprovalStatus.Pending,
        reviewedBy: null,
        managementNote: null,
        editHistory: [],
        materials: [
          {
            componentId: 'component-1',
            componentName: 'Core',
            materialId: 'material-1',
            materialName: 'Copper',
            actualWeight: 12,
          },
          {
            componentId: 'component-1',
            componentName: 'Core',
            materialId: 'material-2',
            materialName: 'Aluminum',
            actualWeight: 6,
          },
        ],
      },
    ]);
    const queryBus = new StubQueryBus();
    queryBus.respondTo(
      GetStandardBomDetailQuery.name,
      standardBomDetailFor('1001', [
        {
          componentId: 'component-1',
          componentName: 'Core',
          materialId: 'material-1',
          materialName: 'Copper',
          weight: 10,
        },
        {
          componentId: 'component-1',
          componentName: 'Core',
          materialId: 'material-2',
          materialName: 'Aluminum',
          weight: 5,
        },
      ]),
    );
    const sut = new GetProductDailyBomsHandler(
      dashboardRepository,
      new StandardBomWeights(queryBus as unknown as QueryBus),
      noShifts(),
    );

    const result = await sut.execute(
      new GetProductDailyBomsQuery(productId, {}),
    );

    expect(result).toEqual([
      {
        id: 'bom-1',
        orderNumber: 'ORD-2001',
        trackingNumber: 'TRK-3001',
        registeredAt: '2026-06-22T04:00:00.000Z',
        registeredBy: 'نیکروش',
        description: 'Initial quality check',
        standardBomId: 'std-1001',
        miCode: '1001',
        sampleLength: 50,
        approvalStatus: 'pending',
        reviewedBy: null,
        managementNote: null,
        editHistory: [],
        score: 3,
        lines: [
          {
            componentId: 'component-1',
            componentName: 'Core',
            materialId: 'material-1',
            materialName: 'Copper',
            actualWeight: 12,
            standardWeight: 10,
            difference: 2,
          },
          {
            componentId: 'component-1',
            componentName: 'Core',
            materialId: 'material-2',
            materialName: 'Aluminum',
            actualWeight: 6,
            standardWeight: 5,
            difference: 1,
          },
        ],
      },
    ]);
  });

  it('sorts the result by score descending', async () => {
    const productId = Identity.new();
    const dashboardRepository = new InMemoryBomDashboardRepository();
    dashboardRepository.respondToProductDailyBoms(productId, [
      {
        id: 'bom-low',
        orderNumber: 'ORD-1',
        trackingNumber: 'TRK-1',
        registeredAt: new Date('2026-06-22T04:00:00.000Z'),
        registeredBy: 'نیکروش',
        description: null,
        standardBomId: 'std-1001',
        miCode: '1001',
        sampleLength: null,
        approvalStatus: ApprovalStatus.Pending,
        reviewedBy: null,
        managementNote: null,
        editHistory: [],
        materials: [
          {
            componentId: 'c1',
            componentName: 'Core',
            materialId: 'm1',
            materialName: 'Copper',
            actualWeight: 10,
          },
        ],
      },
      {
        id: 'bom-high',
        orderNumber: 'ORD-2',
        trackingNumber: 'TRK-2',
        registeredAt: new Date('2026-06-23T04:00:00.000Z'),
        registeredBy: 'نیکروش',
        description: null,
        standardBomId: 'std-1001',
        miCode: '1001',
        sampleLength: null,
        approvalStatus: ApprovalStatus.Pending,
        reviewedBy: null,
        managementNote: null,
        editHistory: [],
        materials: [
          {
            componentId: 'c1',
            componentName: 'Core',
            materialId: 'm1',
            materialName: 'Copper',
            actualWeight: 25,
          },
        ],
      },
      {
        id: 'bom-mid',
        orderNumber: 'ORD-3',
        trackingNumber: 'TRK-3',
        registeredAt: new Date('2026-06-24T04:00:00.000Z'),
        registeredBy: 'نیکروش',
        description: null,
        standardBomId: 'std-1001',
        miCode: '1001',
        sampleLength: null,
        approvalStatus: ApprovalStatus.Pending,
        reviewedBy: null,
        managementNote: null,
        editHistory: [],
        materials: [
          {
            componentId: 'c1',
            componentName: 'Core',
            materialId: 'm1',
            materialName: 'Copper',
            actualWeight: 14,
          },
        ],
      },
    ]);
    const queryBus = new StubQueryBus();
    queryBus.respondTo(
      GetStandardBomDetailQuery.name,
      standardBomDetailFor('1001', [
        {
          componentId: 'c1',
          componentName: 'Core',
          materialId: 'm1',
          materialName: 'Copper',
          weight: 10,
        },
      ]),
    );
    const sut = new GetProductDailyBomsHandler(
      dashboardRepository,
      new StandardBomWeights(queryBus as unknown as QueryBus),
      noShifts(),
    );

    const result = await sut.execute(
      new GetProductDailyBomsQuery(productId, {}),
    );

    expect(result.map((bom) => bom.id)).toEqual([
      'bom-high',
      'bom-mid',
      'bom-low',
    ]);
  });

  it('passes the date-range, approval and number filters through to the dashboard repository unchanged', async () => {
    const productId = Identity.new();
    const dashboardRepository = new InMemoryBomDashboardRepository();
    const queryBus = new StubQueryBus();
    const sut = new GetProductDailyBomsHandler(
      dashboardRepository,
      new StandardBomWeights(queryBus as unknown as QueryBus),
      noShifts(),
    );
    const from = new Date('2026-06-01T00:00:00.000Z');
    const to = new Date('2026-06-30T23:59:59.000Z');

    const filters: BomDashboardFilters = {
      from,
      to,
      approvalStatuses: [ApprovalStatus.Pending],
      reviewers: [''],
      orderNumber: 'ORD-20',
      trackingNumber: 'trk-600',
    };

    await sut.execute(new GetProductDailyBomsQuery(productId, filters));

    expect(dashboardRepository.lastProductId?.equals(productId)).toBe(true);
    expect(dashboardRepository.lastFilters).toEqual(filters);
  });

  it("uses standardWeight 0 when the daily BOM has a material that no longer exists on the standard BOM's current composition", async () => {
    const productId = Identity.new();
    const dashboardRepository = new InMemoryBomDashboardRepository();
    dashboardRepository.respondToProductDailyBoms(productId, [
      {
        id: 'bom-1',
        orderNumber: 'ORD-2001',
        trackingNumber: 'TRK-3001',
        registeredAt: new Date('2026-06-22T04:00:00.000Z'),
        registeredBy: 'نیکروش',
        description: null,
        standardBomId: 'std-1001',
        miCode: '1001',
        sampleLength: null,
        approvalStatus: ApprovalStatus.Pending,
        reviewedBy: null,
        managementNote: null,
        editHistory: [],
        materials: [
          {
            componentId: 'c1',
            componentName: 'Core',
            materialId: 'm-ghost',
            materialName: 'Ghost',
            actualWeight: 7,
          },
        ],
      },
    ]);
    const queryBus = new StubQueryBus();
    queryBus.respondTo(
      GetStandardBomDetailQuery.name,
      standardBomDetailFor('1001', [
        {
          componentId: 'c1',
          componentName: 'Core',
          materialId: 'm-copper',
          materialName: 'Copper',
          weight: 10,
        },
      ]),
    );
    const sut = new GetProductDailyBomsHandler(
      dashboardRepository,
      new StandardBomWeights(queryBus as unknown as QueryBus),
      noShifts(),
    );

    const result = await sut.execute(
      new GetProductDailyBomsQuery(productId, {}),
    );

    expect(result).toEqual([
      {
        id: 'bom-1',
        orderNumber: 'ORD-2001',
        trackingNumber: 'TRK-3001',
        registeredAt: '2026-06-22T04:00:00.000Z',
        registeredBy: 'نیکروش',
        description: undefined,
        standardBomId: 'std-1001',
        miCode: '1001',
        sampleLength: null,
        approvalStatus: 'pending',
        reviewedBy: null,
        managementNote: null,
        editHistory: [],
        score: 7,
        lines: [
          {
            componentId: 'c1',
            componentName: 'Core',
            materialId: 'm-ghost',
            materialName: 'Ghost',
            actualWeight: 7,
            standardWeight: 0,
            difference: 7,
          },
        ],
      },
    ]);
  });

  describe('difference per line', () => {
    it('is the absolute deviation when the actual weight is below the standard weight', async () => {
      const bom = await dailyBomWith([
        { actualWeight: 3.5, standardWeight: 5 },
      ]);

      expect(bom.lines[0].difference).toBe(1.5);
    });

    it('is the same for an actual weight equally far above or below the standard weight', async () => {
      const bom = await dailyBomWith([
        { actualWeight: 3, standardWeight: 5 },
        { actualWeight: 7, standardWeight: 5 },
      ]);

      expect(bom.lines.map((line) => line.difference)).toEqual([2, 2]);
      expect(bom.score).toBe(4);
    });

    // Asserted on the JSON the client receives: an exact float comparison is
    // what this test is about, and `toBeCloseTo` would pass the noisy value.
    it('is free of floating-point noise', async () => {
      const bom = await dailyBomWith([
        { actualWeight: 6.3, standardWeight: 6.1 },
      ]);

      expect(JSON.stringify(bom.lines[0].difference)).toBe('0.2');
    });

    it('keeps the score equal to the sum of the absolute differences, free of floating-point noise', async () => {
      const bom = await dailyBomWith([
        { actualWeight: 6.3, standardWeight: 6.1 },
        { actualWeight: 0.1, standardWeight: 0.2 },
      ]);

      expect(JSON.stringify(bom.score)).toBe('0.3');
    });

    it('leaves an unmeasured line out of the score (issue #136)', async () => {
      const bom = await dailyBomWith([
        { actualWeight: 3, standardWeight: 5 },
        { actualWeight: null, standardWeight: 20 },
      ]);

      expect(bom.lines[1].difference).toBeNull();
      expect(bom.score).toBe(2);
    });
  });

  // Review focus 5 (ADR 0011): a daily BOM whose MI has no standard BOM yet
  // has nothing to be compared to. It never fails the request, and is listed
  // after the scored ones, newest first.
  it('lists the unpinned daily BOMs after the scored ones, newest first, with no score and no standard to compare to', async () => {
    const productId = Identity.new();
    const dashboardRepository = new InMemoryBomDashboardRepository();
    dashboardRepository.respondToProductDailyBoms(productId, [
      unpinnedOrPinnedBom('unpinned-older', null, '2026-06-21T04:00:00.000Z'),
      unpinnedOrPinnedBom('scored', 'std-1001', '2026-06-20T04:00:00.000Z'),
      unpinnedOrPinnedBom('unpinned-newer', null, '2026-06-23T04:00:00.000Z'),
    ]);
    const queryBus = new StubQueryBus();
    queryBus.respondTo(
      GetStandardBomDetailQuery.name,
      standardBomDetailFor('1001', [
        {
          componentId: 'c1',
          componentName: 'Core',
          materialId: 'm1',
          materialName: 'Copper',
          weight: 10,
        },
      ]),
    );
    const sut = new GetProductDailyBomsHandler(
      dashboardRepository,
      new StandardBomWeights(queryBus as unknown as QueryBus),
      noShifts(),
    );

    const result = await sut.execute(
      new GetProductDailyBomsQuery(productId, {}),
    );

    expect(result.map((bom) => [bom.id, bom.standardBomId, bom.score])).toEqual(
      [
        ['scored', 'std-1001', 2],
        ['unpinned-newer', null, null],
        ['unpinned-older', null, null],
      ],
    );
    expect(result[1].lines).toEqual([
      {
        componentId: 'c1',
        componentName: 'Core',
        materialId: 'm1',
        materialName: 'Copper',
        actualWeight: 12,
        standardWeight: null,
        difference: null,
      },
    ]);
    expect(queryBus.executedQueries).toEqual([
      new GetStandardBomDetailQuery('std-1001'),
    ]);
  });

  it('returns an empty list when the product has no daily BOMs in the range', async () => {
    const productId = Identity.new();
    const dashboardRepository = new InMemoryBomDashboardRepository();
    const queryBus = new StubQueryBus();
    const sut = new GetProductDailyBomsHandler(
      dashboardRepository,
      new StandardBomWeights(queryBus as unknown as QueryBus),
      noShifts(),
    );

    const result = await sut.execute(
      new GetProductDailyBomsQuery(productId, {}),
    );

    expect(result).toEqual([]);
    expect(queryBus.executedQueries).toEqual([]);
  });

  it('dispatches one GetStandardBomDetailQuery per standard BOM the daily BOMs are pinned to', async () => {
    const productId = Identity.new();
    const dashboardRepository = new InMemoryBomDashboardRepository();
    dashboardRepository.respondToProductDailyBoms(productId, [
      {
        id: 'bom-1',
        orderNumber: 'ORD-2001',
        trackingNumber: 'TRK-3001',
        registeredAt: new Date('2026-06-22T04:00:00.000Z'),
        registeredBy: 'نیکروش',
        description: null,
        standardBomId: 'std-1001',
        miCode: '1001',
        sampleLength: null,
        approvalStatus: ApprovalStatus.Pending,
        reviewedBy: null,
        managementNote: null,
        editHistory: [],
        materials: [],
      },
      {
        id: 'bom-2',
        orderNumber: 'ORD-2002',
        trackingNumber: 'TRK-3002',
        registeredAt: new Date('2026-06-23T04:00:00.000Z'),
        registeredBy: 'نیکروش',
        description: null,
        standardBomId: 'std-1002',
        miCode: '1002',
        sampleLength: null,
        approvalStatus: ApprovalStatus.Pending,
        reviewedBy: null,
        managementNote: null,
        editHistory: [],
        materials: [],
      },
    ]);
    const queryBus = new StubQueryBus();
    queryBus.respondTo(
      GetStandardBomDetailQuery.name,
      standardBomDetailFor('1001', []),
    );
    const sut = new GetProductDailyBomsHandler(
      dashboardRepository,
      new StandardBomWeights(queryBus as unknown as QueryBus),
      noShifts(),
    );

    await sut.execute(new GetProductDailyBomsQuery(productId, {}));

    expect(queryBus.executedQueries).toEqual([
      new GetStandardBomDetailQuery('std-1001'),
      new GetStandardBomDetailQuery('std-1002'),
    ]);
  });

  it('carries each daily BOM’s edit details, each with its rendered heading', async () => {
    const productId = Identity.new();
    const dashboardRepository = new InMemoryBomDashboardRepository();
    dashboardRepository.respondToProductDailyBoms(productId, [
      {
        id: 'bom-1',
        orderNumber: 'ORD-5002',
        trackingNumber: 'TRK-5002',
        registeredAt: new Date('2026-06-22T04:00:00.000Z'),
        registeredBy: 'نیکروش',
        description: null,
        standardBomId: 'std-1001',
        miCode: '1001',
        sampleLength: null,
        approvalStatus: ApprovalStatus.Pending,
        reviewedBy: null,
        managementNote: null,
        editHistory: [CORRECTION],
        materials: [],
      },
    ]);
    const queryBus = new StubQueryBus();
    queryBus.respondTo(
      GetStandardBomDetailQuery.name,
      standardBomDetailFor('1001', []),
    );
    const sut = new GetProductDailyBomsHandler(
      dashboardRepository,
      new StandardBomWeights(queryBus as unknown as QueryBus),
      noShifts(),
    );

    const [bom] = await sut.execute(
      new GetProductDailyBomsQuery(productId, {}),
    );

    expect(bom.editHistory).toEqual([CORRECTION_READ_MODEL]);
  });

  it("carries each daily BOM's approval status, reviewer and management note", async () => {
    const productId = Identity.new();
    const dashboardRepository = new InMemoryBomDashboardRepository();
    dashboardRepository.respondToProductDailyBoms(productId, [
      {
        id: 'bom-1',
        orderNumber: 'ORD-5002',
        trackingNumber: 'TRK-5002',
        registeredAt: new Date('2026-06-22T04:00:00.000Z'),
        registeredBy: 'نیکروش',
        description: null,
        standardBomId: 'std-1001',
        miCode: '1001',
        sampleLength: null,
        approvalStatus: ApprovalStatus.Approved,
        reviewedBy: 'مصطفی',
        managementNote: 'وزن مس اصلاح شد',
        editHistory: [],
        materials: [],
      },
    ]);
    const queryBus = new StubQueryBus();
    queryBus.respondTo(
      GetStandardBomDetailQuery.name,
      standardBomDetailFor('1001', []),
    );
    const sut = new GetProductDailyBomsHandler(
      dashboardRepository,
      new StandardBomWeights(queryBus as unknown as QueryBus),
      noShifts(),
    );

    const [bom] = await sut.execute(
      new GetProductDailyBomsQuery(productId, {}),
    );

    expect(bom.approvalStatus).toBe('approved');
    expect(bom.reviewedBy).toBe('مصطفی');
    expect(bom.managementNote).toBe('وزن مس اصلاح شد');
  });

  it('lists from within the stretches of the shifts asked for', async () => {
    const dashboardRepository = new InMemoryBomDashboardRepository();
    const sut = new GetProductDailyBomsHandler(
      dashboardRepository,
      new StandardBomWeights(new StubQueryBus() as unknown as QueryBus),
      shiftsResolvedToWindows(),
    );

    await sut.execute(
      new GetProductDailyBomsQuery(Identity.new(), { shifts: SHIFTS }),
    );

    expect(dashboardRepository.lastFilters).toEqual({
      shifts: SHIFTS,
      registeredInWindows: WINDOWS,
    });
  });
});
