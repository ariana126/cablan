import { randomUUID } from 'node:crypto';

import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import {
  BomDashboardRepository,
  ProductDashboardSummaryRecord,
} from '@boms/application/service/bom-dashboard.repository';
import { Bom } from '@boms/domain/bom.aggregate';
import { BomRepository } from '@boms/domain/service/bom.repository';
import { ApprovalStatus } from '@boms/domain/value/approval-status';
import { BomComponentLine } from '@boms/domain/value/bom-component-line.vo';
import { BomMaterialLine } from '@boms/domain/value/bom-material-line.vo';
import { MiClone } from '@boms/domain/value/mi-clone';
import { OrderNumber } from '@boms/domain/value/order-number.vo';
import { TrackingNumber } from '@boms/domain/value/tracking-number.vo';
import { Weight } from '@boms/domain/value/weight.vo';
import { BomsModule } from '@boms/infrastructure/boms.module';
import { Identity } from '@framework/domain';
import {
  ActorContextModule,
  AuthModule,
  ClockModule,
  DomainEventsModule,
  EmailModule,
  PrismaModule,
  PrismaService,
  PrismaTransactionsModule,
} from '@framework/infrastructure';
import { IdentityModule } from '@identity/infrastructure/identity.module';
import { ConfigModule } from '@nestjs/config';
import { CqrsModule } from '@nestjs/cqrs';
import { Test, TestingModule } from '@nestjs/testing';
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';

import {
  MiRow,
  removeMiRows,
  seedMi,
  seedStandardBom,
} from './support/mi-rows';

// The dashboard's approval filters against real Postgres. The `where` they
// build is the report's own `toWhereInput` (whose `''` reviewer case
// `bom-approval.int-spec.ts` pins); what only a database can show is that the
// product list's `groupBy` counts and dates only the matching daily BOMs, and
// that `''` and `[]` keep their meaning on both reads. Every case uses a fresh
// MI with a standard BOM for a fresh product id and deletes its own rows; nothing
// truncates. Daily BOMs are saved with no actor in context, so no audit entry
// is written.
function rowOf(
  rows: ProductDashboardSummaryRecord[],
  productId: string,
): ProductDashboardSummaryRecord | undefined {
  return rows.find((row) => row.productId === productId);
}

describe('daily-BOM dashboard approval filters', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let boms: BomRepository;
  let dashboard: BomDashboardRepository;
  let createdBomIds: string[] = [];
  let createdMiIds: string[] = [];

  // An MI of a fresh product with a standard BOM: the dashboard maps a daily
  // BOM to its product through its MI (ADR 0011). There are no cross-module
  // foreign keys, so the product id need not name a real product.
  async function standardBomOfNewProduct() {
    const mi = await seedMi(prisma, {
      productName: `Integration product ${randomUUID()}`,
    });
    createdMiIds.push(mi.id);
    const { id } = await seedStandardBom(prisma, mi);
    return { ...mi, standardBomId: id };
  }

  // Registers (and, given a reviewer, approves) a daily BOM against the
  // standard BOM, returning its id and the `createdAt` Postgres stamped.
  async function savedBom(
    standardBom: MiRow & { standardBomId: string },
    approvedBy?: string,
    numbers?: { orderNumber: string; trackingNumber: string },
  ): Promise<{ id: string; registeredAt: Date }> {
    const bom = Bom.registerUnsampled(
      MiClone.of({
        manufacturingInstructionId: Identity.fromString(standardBom.id),
        miCode: standardBom.miCode,
        productName: standardBom.productName,
        productCode: 'P-1',
        standardLength: 305,
      }),
      Identity.fromString(standardBom.standardBomId),
      OrderNumber.fromString(numbers?.orderNumber ?? `ORD-${randomUUID()}`),
      TrackingNumber.fromString(
        numbers?.trackingNumber ?? `TRK-${randomUUID()}`,
      ),
      undefined,
      'نیکروش',
      [
        BomComponentLine.of(Identity.new(), 'Core', [
          BomMaterialLine.of(Identity.new(), 'Copper', Weight.ofGrams(12)),
        ]),
      ],
    );
    if (approvedBy !== undefined) {
      bom.approve(approvedBy);
    }
    createdBomIds.push(bom.id.asString());
    await boms.save(bom);
    const row = await prisma.bom.findUniqueOrThrow({
      where: { id: bom.id.asString() },
      select: { createdAt: true },
    });
    return { id: bom.id.asString(), registeredAt: row.createdAt };
  }

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        // The container's environment (.env.test via Compose) is the config.
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        CqrsModule.forRoot(),
        AuthModule,
        ActorContextModule,
        ClockModule,
        EmailModule,
        PrismaModule,
        PrismaTransactionsModule,
        DomainEventsModule,
        IdentityModule,
        BomsModule,
        ShiftSchedulingModule,
        AuditLoggingModule,
      ],
    }).compile();
    await moduleRef.init();

    prisma = moduleRef.get(PrismaService, { strict: false });
    boms = moduleRef.get(BomRepository, { strict: false });
    dashboard = moduleRef.get(BomDashboardRepository, { strict: false });
  });

  afterEach(async () => {
    await prisma.bom.deleteMany({ where: { id: { in: createdBomIds } } });
    await removeMiRows(prisma, createdMiIds);
    createdBomIds = [];
    createdMiIds = [];
  });

  afterAll(async () => {
    await moduleRef?.close();
  });

  it('counts and dates a product over its matching daily BOMs only', async () => {
    const standardBom = await standardBomOfNewProduct();
    const approved = await savedBom(standardBom, 'مصطفی');
    const pending = await savedBom(standardBom);

    const unfiltered = await dashboard.listDashboardProducts({});
    const onlyApproved = await dashboard.listDashboardProducts({
      approvalStatuses: [ApprovalStatus.Approved],
    });

    // `createdAt` is Postgres' `now()`, not the test stack's pinned clock, so
    // the two registrations' instants are compared as stored, not assumed.
    const newest = new Date(
      Math.max(approved.registeredAt.getTime(), pending.registeredAt.getTime()),
    );
    expect(rowOf(unfiltered, standardBom.productId)).toEqual(
      expect.objectContaining({ dailyBomCount: 2, lastRegisteredAt: newest }),
    );
    expect(rowOf(onlyApproved, standardBom.productId)).toEqual(
      expect.objectContaining({
        dailyBomCount: 1,
        lastRegisteredAt: approved.registeredAt,
      }),
    );
  });

  it('drops a product none of whose daily BOMs match', async () => {
    const standardBom = await standardBomOfNewProduct();
    await savedBom(standardBom);

    const approvedByMostafa = await dashboard.listDashboardProducts({
      reviewers: ['مصطفی'],
    });
    const nothing = await dashboard.listDashboardProducts({
      approvalStatuses: [],
    });

    expect(rowOf(approvedByMostafa, standardBom.productId)).toBeUndefined();
    expect(rowOf(nothing, standardBom.productId)).toBeUndefined();
  });

  it("reads '' among the reviewers as a daily BOM with no reviewer, on the per-product list", async () => {
    const standardBom = await standardBomOfNewProduct();
    const approved = await savedBom(standardBom, 'مصطفی');
    const pending = await savedBom(standardBom);
    const productId = Identity.fromString(standardBom.productId);

    const noReviewer = await dashboard.listProductDailyBoms(productId, {
      reviewers: [''],
    });
    const mostafaOrNone = await dashboard.listProductDailyBoms(productId, {
      reviewers: ['مصطفی', ''],
    });
    const approvedWithNoApprover = await dashboard.listProductDailyBoms(
      productId,
      { approvalStatuses: [ApprovalStatus.Approved], reviewers: [''] },
    );

    expect(noReviewer.map((record) => record.id)).toEqual([pending.id]);
    expect(mostafaOrNone).toHaveLength(2);
    expect(mostafaOrNone.map((record) => record.id)).toEqual(
      expect.arrayContaining([approved.id, pending.id]),
    );
    // Both filters must hold, and an approved daily BOM always has a reviewer.
    expect(approvedWithNoApprover).toEqual([]);
  });

  it('matches order and tracking numbers by a trimmed, case-insensitive substring', async () => {
    // A token unique to this run keeps the searches from matching other rows.
    const token = randomUUID().slice(0, 8).toUpperCase();
    const standardBom = await standardBomOfNewProduct();
    const first = await savedBom(standardBom, undefined, {
      orderNumber: `ORD-${token}-2001`,
      trackingNumber: `TRK-${token}-6001`,
    });
    const second = await savedBom(standardBom, undefined, {
      orderNumber: `ORD-${token}-2002`,
      trackingNumber: `TRK-${token}-7001`,
    });
    const productId = Identity.fromString(standardBom.productId);

    const byTrackingPrefix = await dashboard.listDashboardProducts({
      trackingNumber: `  trk-${token.toLowerCase()}-600 `,
    });
    const byBothNumbers = await dashboard.listProductDailyBoms(productId, {
      orderNumber: `${token}-200`,
      trackingNumber: '7001',
    });
    const blank = await dashboard.listProductDailyBoms(productId, {
      orderNumber: ' '.repeat(3),
    });

    expect(rowOf(byTrackingPrefix, standardBom.productId)).toEqual(
      expect.objectContaining({
        dailyBomCount: 1,
        lastRegisteredAt: first.registeredAt,
      }),
    );
    expect(byBothNumbers.map((record) => record.id)).toEqual([second.id]);
    expect(blank).toHaveLength(2);
  });

  it('keeps what was registered inside any shift window, its start included and its end not', async () => {
    const standardBom = await standardBomOfNewProduct();
    const morning = {
      start: new Date('2024-06-21T03:30:00.000Z'),
      end: new Date('2024-06-21T11:30:00.000Z'),
    };
    const night = {
      start: new Date('2024-07-22T19:30:00.000Z'),
      end: new Date('2024-07-23T03:30:00.000Z'),
    };
    // Postgres stamps `createdAt` itself, so it is moved after the save.
    async function registeredAt(instant: Date): Promise<string> {
      const { id } = await savedBom(standardBom);
      await prisma.bom.update({
        where: { id },
        data: { createdAt: instant },
      });
      return id;
    }
    const atMorningStart = await registeredAt(morning.start);
    await registeredAt(morning.end);
    // Between the two windows.
    await registeredAt(new Date('2024-07-01T08:00:00.000Z'));
    const insideNight = await registeredAt(
      new Date('2024-07-23T00:00:00.000Z'),
    );
    const filters = { registeredInWindows: [morning, night] };

    const products = await dashboard.listDashboardProducts(filters);
    const dailyBoms = await dashboard.listProductDailyBoms(
      Identity.fromString(standardBom.productId),
      filters,
    );

    expect(rowOf(products, standardBom.productId)).toEqual(
      expect.objectContaining({ dailyBomCount: 2 }),
    );
    expect(dailyBoms).toHaveLength(2);
    expect(dailyBoms.map((record) => record.id)).toEqual(
      expect.arrayContaining([atMorningStart, insideNight]),
    );
  });
});
