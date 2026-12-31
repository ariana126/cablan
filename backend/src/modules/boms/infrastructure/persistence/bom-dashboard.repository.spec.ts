import { ApprovalStatus } from '@boms/domain/value/approval-status';
import { BomEditRecord } from '@boms/domain/value/bom-edit-record.vo';
import { Identity } from '@framework/domain';
import { PrismaService } from '@framework/infrastructure';

import { PrismaBomDashboardRepository } from './bom-dashboard.repository';
import { toWhereInput } from './bom-report.repository';

// `listDashboardProducts` groups daily BOMs by the MI they are made by (ADR 0011) and then folds
// the groups of one product's MIs together. The fold is the only logic here, so Prisma is faked at the two
// calls it makes rather than reached through a database.
function repositoryOver(
  groups: {
    manufacturingInstructionId: string;
    count: number;
    newest: Date;
  }[],
  mis: { id: string; productId: string; productName: string }[],
) {
  const prisma = {
    bom: {
      groupBy: jest.fn().mockResolvedValue(
        groups.map((group) => ({
          manufacturingInstructionId: group.manufacturingInstructionId,
          _count: { _all: group.count },
          _max: { createdAt: group.newest },
        })),
      ),
    },
    manufacturingInstruction: {
      findMany: jest.fn().mockResolvedValue(mis),
    },
  };
  return new PrismaBomDashboardRepository(prisma as unknown as PrismaService);
}

describe('PrismaBomDashboardRepository.listDashboardProducts', () => {
  it('sums the counts of a product’s MIs and keeps the newest registration', async () => {
    const sut = repositoryOver(
      [
        {
          manufacturingInstructionId: 'mi-1',
          count: 2,
          newest: new Date('2026-06-21T04:00:00.000Z'),
        },
        {
          manufacturingInstructionId: 'mi-2',
          count: 3,
          newest: new Date('2026-06-23T04:00:00.000Z'),
        },
        {
          manufacturingInstructionId: 'mi-3',
          count: 1,
          newest: new Date('2026-06-22T04:00:00.000Z'),
        },
      ],
      [
        { id: 'mi-1', productId: 'p1', productName: 'Alpha' },
        { id: 'mi-2', productId: 'p1', productName: 'Alpha' },
        { id: 'mi-3', productId: 'p1', productName: 'Alpha' },
      ],
    );

    const result = await sut.listDashboardProducts({});

    expect(result).toEqual([
      {
        productId: 'p1',
        productName: 'Alpha',
        dailyBomCount: 6,
        lastRegisteredAt: new Date('2026-06-23T04:00:00.000Z'),
      },
    ]);
  });

  it('lists products by name and gives each its own newest registration', async () => {
    const sut = repositoryOver(
      [
        {
          manufacturingInstructionId: 'mi-2',
          count: 1,
          newest: new Date('2026-06-20T04:00:00.000Z'),
        },
        {
          manufacturingInstructionId: 'mi-1',
          count: 4,
          newest: new Date('2026-06-22T04:00:00.000Z'),
        },
      ],
      [
        { id: 'mi-1', productId: 'p1', productName: 'Alpha' },
        { id: 'mi-2', productId: 'p2', productName: 'Bravo' },
      ],
    );

    const result = await sut.listDashboardProducts({});

    expect(
      result.map((row) => [
        row.productName,
        row.lastRegisteredAt.toISOString(),
      ]),
    ).toEqual([
      ['Alpha', '2026-06-22T04:00:00.000Z'],
      ['Bravo', '2026-06-20T04:00:00.000Z'],
    ]);
  });
});

function dashboardRepositoryReturning(bomRow: Record<string, unknown>) {
  const prisma = {
    bom: { findMany: jest.fn().mockResolvedValue([bomRow]) },
    manufacturingInstruction: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 'mi-1', productName: 'Alpha' }]),
    },
  };
  return new PrismaBomDashboardRepository(prisma as unknown as PrismaService);
}

function dailyBomRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'bom-1',
    orderNumber: 'ORD-1',
    trackingNumber: 'TRK-1',
    createdAt: new Date('2026-06-22T04:00:00.000Z'),
    registeredBy: 'نیکروش',
    description: null,
    standardBomId: 'sb-1',
    miCode: '1001',
    approvalStatus: 'pending',
    reviewedBy: null,
    managementNote: null,
    editHistory: [],
    components: [],
    ...overrides,
  };
}

describe('PrismaBomDashboardRepository.listProductDailyBoms', () => {
  it('carries the QC operator who registered each daily BOM', async () => {
    const sut = dashboardRepositoryReturning(dailyBomRow());

    const [record] = await sut.listProductDailyBoms(Identity.new(), {});

    expect(record.registeredBy).toBe('نیکروش');
  });

  // ADR 0011: pinned or not, every daily BOM of the product's MIs is listed.
  it('carries each daily BOM’s pin and MI code, none while it waits for a standard BOM', async () => {
    const pinned = await dashboardRepositoryReturning(
      dailyBomRow(),
    ).listProductDailyBoms(Identity.new(), {});
    const waiting = await dashboardRepositoryReturning(
      dailyBomRow({ standardBomId: null }),
    ).listProductDailyBoms(Identity.new(), {});

    expect([pinned[0].standardBomId, pinned[0].miCode]).toEqual([
      'sb-1',
      '1001',
    ]);
    expect(waiting[0].standardBomId).toBeNull();
  });

  it('carries each daily BOM’s approval status, reviewer and management note', async () => {
    const sut = dashboardRepositoryReturning(
      dailyBomRow({
        approvalStatus: 'approved',
        reviewedBy: 'مصطفی',
        managementNote: 'وزن مس اصلاح شد',
      }),
    );

    const [record] = await sut.listProductDailyBoms(Identity.new(), {});

    expect(record.approvalStatus).toBe('approved');
    expect(record.reviewedBy).toBe('مصطفی');
    expect(record.managementNote).toBe('وزن مس اصلاح شد');
  });

  it('carries each daily BOM’s stored edit details', async () => {
    const sut = dashboardRepositoryReturning(
      dailyBomRow({
        editHistory: [
          {
            editedBy: 'نیکروش',
            editedAt: '2024-09-05T06:30:00.000Z',
            reason: 'خطای ترازو',
            changes: ['شماره ردیابی از TRK-1 به TRK-2 تغییر کرد'],
          },
        ],
      }),
    );

    const [record] = await sut.listProductDailyBoms(Identity.new(), {});

    expect(record.editHistory).toEqual([
      BomEditRecord.of(
        'نیکروش',
        new Date('2024-09-05T06:30:00.000Z'),
        'خطای ترازو',
        ['شماره ردیابی از TRK-1 به TRK-2 تغییر کرد'],
      ),
    ]);
  });
});

// The approval filters reuse the report's `toWhereInput`, so their full truth table is pinned there
// (and against Postgres in `bom-approval.int-spec.ts`); these cases pin that both dashboard reads
// hand that same translation to their query — counts and newest registrations included, since
// `groupBy` aggregates only over the rows its `where` lets through.
// A Prisma query fake that answers nothing and records the `where` it was given.
function whereRecordingQuery() {
  return jest
    .fn<Promise<never[]>, [{ where: unknown }]>()
    .mockResolvedValue([]);
}

describe('PrismaBomDashboardRepository approval filters', () => {
  const from = new Date('2026-06-21T00:00:00.000Z');
  const to = new Date('2026-06-26T00:00:00.000Z');

  it('counts only the daily BOMs matching the approval filters, alongside the date range', async () => {
    const groupBy = whereRecordingQuery();
    const prisma = { bom: { groupBy } };
    const sut = new PrismaBomDashboardRepository(
      prisma as unknown as PrismaService,
    );

    await sut.listDashboardProducts({
      from,
      to,
      approvalStatuses: [ApprovalStatus.Approved],
      reviewers: ['مصطفی', ''],
    });

    expect(groupBy.mock.calls[0][0].where).toEqual(
      toWhereInput({
        registeredAtFrom: from,
        registeredAtTo: to,
        approvalStatuses: [ApprovalStatus.Approved],
        reviewers: ['مصطفی', ''],
      }),
    );
  });

  it('lists only the product’s daily BOMs matching the approval filters', async () => {
    const findMany = whereRecordingQuery();
    const prisma = {
      bom: { findMany },
      manufacturingInstruction: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'mi-1', productName: 'Alpha' }]),
      },
    };
    const sut = new PrismaBomDashboardRepository(
      prisma as unknown as PrismaService,
    );

    await sut.listProductDailyBoms(Identity.new(), {
      approvalStatuses: [],
      reviewers: [''],
    });

    expect(findMany.mock.calls[0][0].where).toEqual({
      manufacturingInstructionId: { in: ['mi-1'] },
      ...toWhereInput({ approvalStatuses: [], reviewers: [''] }),
    });
  });

  it('counts only the daily BOMs registered inside the shift windows', async () => {
    const groupBy = whereRecordingQuery();
    const prisma = { bom: { groupBy } };
    const sut = new PrismaBomDashboardRepository(
      prisma as unknown as PrismaService,
    );
    const registeredInWindows = [{ start: from, end: to }];

    await sut.listDashboardProducts({ registeredInWindows });

    expect(groupBy.mock.calls[0][0].where).toEqual(
      toWhereInput({ registeredInWindows }),
    );
  });

  it('lists only the product’s daily BOMs registered inside the shift windows', async () => {
    const findMany = whereRecordingQuery();
    const prisma = {
      bom: { findMany },
      manufacturingInstruction: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'mi-1', productName: 'Alpha' }]),
      },
    };
    const sut = new PrismaBomDashboardRepository(
      prisma as unknown as PrismaService,
    );

    await sut.listProductDailyBoms(Identity.new(), { registeredInWindows: [] });

    expect(findMany.mock.calls[0][0].where).toEqual({
      manufacturingInstructionId: { in: ['mi-1'] },
      AND: [{ id: { in: [] } }],
    });
  });

  it('leaves an absent filter unfiltered', async () => {
    const groupBy = whereRecordingQuery();
    const prisma = { bom: { groupBy } };
    const sut = new PrismaBomDashboardRepository(
      prisma as unknown as PrismaService,
    );

    await sut.listDashboardProducts({});

    expect(groupBy.mock.calls[0][0].where).toEqual({});
  });
});

// The order/tracking-number searches are the dashboard's own: one trimmed text each, matched as a
// case-insensitive substring and ANDed with the report's filters. Postgres' reading of them
// (`ILIKE '%…%'`) is pinned in `bom-dashboard-filters.int-spec.ts`.
describe('PrismaBomDashboardRepository number searches', () => {
  it('counts only the daily BOMs whose numbers contain the trimmed texts, alongside the other filters', async () => {
    const groupBy = whereRecordingQuery();
    const prisma = { bom: { groupBy } };
    const sut = new PrismaBomDashboardRepository(
      prisma as unknown as PrismaService,
    );

    await sut.listDashboardProducts({
      approvalStatuses: [ApprovalStatus.Pending],
      orderNumber: '  ord-20 ',
      trackingNumber: '6001\t',
    });

    expect(groupBy.mock.calls[0][0].where).toEqual({
      AND: [
        toWhereInput({ approvalStatuses: [ApprovalStatus.Pending] }),
        { orderNumber: { contains: 'ord-20', mode: 'insensitive' } },
        { trackingNumber: { contains: '6001', mode: 'insensitive' } },
      ],
    });
  });

  it('lists only the product’s daily BOMs whose tracking number contains the text', async () => {
    const findMany = whereRecordingQuery();
    const prisma = {
      bom: { findMany },
      manufacturingInstruction: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'mi-1', productName: 'Alpha' }]),
      },
    };
    const sut = new PrismaBomDashboardRepository(
      prisma as unknown as PrismaService,
    );

    await sut.listProductDailyBoms(Identity.new(), {
      trackingNumber: 'TRK-600',
    });

    expect(findMany.mock.calls[0][0].where).toEqual({
      manufacturingInstructionId: { in: ['mi-1'] },
      AND: [
        {},
        { trackingNumber: { contains: 'TRK-600', mode: 'insensitive' } },
      ],
    });
  });

  it('leaves a blank or whitespace-only search unfiltered', async () => {
    const groupBy = whereRecordingQuery();
    const prisma = { bom: { groupBy } };
    const sut = new PrismaBomDashboardRepository(
      prisma as unknown as PrismaService,
    );

    await sut.listDashboardProducts({
      orderNumber: '',
      trackingNumber: ' '.repeat(3),
    });

    expect(groupBy.mock.calls[0][0].where).toEqual({});
  });
});
