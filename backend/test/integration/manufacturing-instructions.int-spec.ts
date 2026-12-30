import { randomUUID } from 'node:crypto';

import { AuditLogRepository } from '@audit-logging/application/service/audit-log.repository';
import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { DefineOrderCommand } from '@boms/application/commands/define-order/define-order.command';
import { RegisterBomCommand } from '@boms/application/commands/register-bom/register-bom.command';
import { BomRepository } from '@boms/domain/service/bom.repository';
import { OrderNumber } from '@boms/domain/value/order-number.vo';
import { SampleLength } from '@boms/domain/value/sample-length.vo';
import { TrackingNumber } from '@boms/domain/value/tracking-number.vo';
import { BomsModule } from '@boms/infrastructure/boms.module';
import {
  ApplyToRelatedRecords,
  RecordHasDependents,
} from '@framework/application';
import { Identity, Role } from '@framework/domain';
import {
  ActorContextMiddleware,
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
import { DeleteStandardBomCommand } from '@manufacturing-instructions/application/commands/delete-standard-bom/delete-standard-bom.command';
import { EditManufacturingInstructionCommand } from '@manufacturing-instructions/application/commands/edit-manufacturing-instruction/edit-manufacturing-instruction.command';
import { EditStandardBomCommand } from '@manufacturing-instructions/application/commands/edit-standard-bom/edit-standard-bom.command';
import { RegisterStandardBomCommand } from '@manufacturing-instructions/application/commands/register-standard-bom/register-standard-bom.command';
import { MiCodeAlreadyExists } from '@manufacturing-instructions/application/exceptions';
import { GetManufacturingInstructionQuery } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction/get-manufacturing-instruction.query';
import { ManufacturingInstructionReadModel } from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import { ReportStandardBomsQuery } from '@manufacturing-instructions/application/queries/report-standard-boms/report-standard-boms.query';
import { StandardBomReportPage } from '@manufacturing-instructions/application/queries/report-standard-boms/standard-bom-report.read-model';
import { ManufacturingInstructionRepository } from '@manufacturing-instructions/domain/service/manufacturing-instruction.repository';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { StandardLength } from '@manufacturing-instructions/domain/value/standard-length.vo';
import { ManufacturingInstructionsModule } from '@manufacturing-instructions/infrastructure/manufacturing-instructions.module';
import { ConfigModule } from '@nestjs/config';
import { CommandBus, CqrsModule, QueryBus } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { ProductsModule } from '@products/infrastructure/products.module';
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';
import { Request, Response } from 'express';

import {
  madeBy,
  MiRow,
  removeMiRows,
  seedMi,
  seedStandardBom,
} from './support/mi-rows';

// ADR 0011 against Postgres, through the app's real module graph (no HTTP):
// a standard BOM registered late pins the daily BOMs waiting for one in its
// own transaction, touching nothing else of them, and never re-pins one;
// two registrations for one MI at once leave one current standard BOM, the
// waiting daily BOMs pinned to the first committed; a daily BOM registered
// while a standard BOM is is pinned either way; a pin written late survives
// a save of the daily BOM loaded before it; deleting the only standard BOM
// leaves the waiting daily BOMs waiting; an MI's change commits or rolls back
// with its audit entry (ADR 0007); its standard length is carried into its
// daily BOMs; and the report reads by MI code, then in registration order.
// Every case uses fresh ids and names and deletes its own rows; nothing
// truncates.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';

type Review =
  | { approvalStatus: 'pending' }
  | {
      approvalStatus: 'approved' | 'rejected';
      reviewedBy: string;
      managementNote: string;
    };

/** The MI's every line weighed `grams`. */
function weightsOf(of: MiRow, grams = 10) {
  return of.components.flatMap(({ componentId, materials }) =>
    materials.map(({ materialId }) => ({
      componentId,
      materialId,
      weight: grams,
    })),
  );
}

function recoded(of: MiRow, miCode: string) {
  return new EditManufacturingInstructionCommand(
    Identity.fromString(of.id),
    ApplyToRelatedRecords.notAsked(),
    MiCode.fromString(miCode),
  );
}

function byText(a: string, b: string): number {
  return a.localeCompare(b);
}

function at(iso: string): { createdAt: Date } {
  return { createdAt: new Date(iso) };
}

describe('manufacturing instructions and their standard BOMs', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let queryBus: QueryBus;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;
  let boms: BomRepository;
  let auditLog: AuditLogRepository;
  let mis: ManufacturingInstructionRepository;

  let actorId: string;
  let miIds: string[] = [];
  let orderNumbers: string[] = [];

  // Runs `work` the way a request does: through the real
  // ActorContextMiddleware, carrying a bearer token whose `sub` is the actor.
  function asSystemAdmin<T>(work: () => Promise<T>): Promise<T> {
    const request = {
      headers: { authorization: `Bearer ${jwt.sign({ sub: actorId })}` },
    } as unknown as Request;
    return new Promise<T>((resolve, reject) => {
      actorMiddleware.use(request, {} as Response, () => {
        work().then(resolve, reject);
      });
    });
  }

  function execute<T = void>(command: object): Promise<T> {
    return asSystemAdmin(() => commandBus.execute<object, T>(command));
  }

  async function mi(given: Partial<MiRow> = {}): Promise<MiRow> {
    const row = await seedMi(prisma, given);
    miIds.push(row.id);
    return row;
  }

  function registerStandardBom(of: MiRow): Promise<{ id: string }> {
    return execute(
      new RegisterStandardBomCommand(
        Identity.fromString(of.id),
        true,
        undefined,
        weightsOf(of),
      ),
    );
  }

  /** A daily BOM of `of`, pinned to `standardBomId` or waiting (`null`). */
  async function dailyBom(
    of: MiRow,
    standardBomId: string | null,
    review?: Review,
    db: Prisma.TransactionClient = prisma,
  ) {
    return db.bom.create({
      data: {
        ...madeBy(of, standardBomId),
        ...(review ?? { approvalStatus: 'pending' }),
        orderNumber: `ORD-${randomUUID()}`,
        trackingNumber: `TRK-${randomUUID()}`,
        registeredBy: 'نیکروش',
        components: {
          create: of.components.map((line, position) => ({
            componentId: line.componentId,
            name: line.name,
            position,
            materials: {
              create: line.materials.map((material, at) => ({
                ...material,
                weight: 11,
                position: at,
              })),
            },
          })),
        },
      },
    });
  }

  function pinOf(bomId: string) {
    return prisma.bom
      .findUniqueOrThrow({
        where: { id: bomId },
        select: { standardBomId: true },
      })
      .then(({ standardBomId }) => standardBomId);
  }

  function readMi(of: MiRow) {
    return queryBus.execute<
      GetManufacturingInstructionQuery,
      ManufacturingInstructionReadModel
    >(new GetManufacturingInstructionQuery(Identity.fromString(of.id)));
  }

  /** An order assigning `of`, so a daily BOM of it can be registered. */
  async function orderFor(of: MiRow): Promise<string> {
    const orderNumber = `ORD-${randomUUID()}`;
    orderNumbers.push(orderNumber);
    await execute(
      new DefineOrderCommand(OrderNumber.fromString(orderNumber), [of.miCode]),
    );
    return orderNumber;
  }

  function registerDailyBom(of: MiRow, orderNumber: string) {
    return execute<{ id: string }>(
      new RegisterBomCommand(
        of.miCode,
        OrderNumber.fromString(orderNumber),
        TrackingNumber.fromString(`TRK-${randomUUID()}`),
        undefined,
        SampleLength.ofCentimetres(100),
        of.components.map(({ componentId, materials }) => ({
          componentId,
          materials: materials.map(({ materialId }) => ({
            materialId,
            sampleWeight: 12,
          })),
        })),
        'نیکروش',
      ),
    );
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
        ProductsModule,
        ManufacturingInstructionsModule,
        BomsModule,
        ShiftSchedulingModule,
        AuditLoggingModule,
      ],
    }).compile();
    await moduleRef.init();

    prisma = moduleRef.get(PrismaService, { strict: false });
    commandBus = moduleRef.get(CommandBus, { strict: false });
    queryBus = moduleRef.get(QueryBus, { strict: false });
    jwt = moduleRef.get(JwtService, { strict: false });
    actorMiddleware = moduleRef.get(ActorContextMiddleware, { strict: false });
    boms = moduleRef.get(BomRepository, { strict: false });
    auditLog = moduleRef.get(AuditLogRepository, { strict: false });
    mis = moduleRef.get(ManufacturingInstructionRepository, { strict: false });

    actorId = randomUUID();
    await prisma.user.create({
      data: {
        id: actorId,
        name: `یاشار ${actorId}`,
        username: `integration-${actorId}`,
        passwordHash: UNUSABLE_HASH,
        role: Role.SystemAdmin,
      },
    });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    const where = { manufacturingInstructionId: { in: miIds } };
    const [standardBoms, dailyBoms, orders] = await Promise.all([
      prisma.standardBom.findMany({ where, select: { id: true } }),
      prisma.bom.findMany({ where, select: { id: true } }),
      prisma.order.findMany({
        where: { orderNumber: { in: orderNumbers } },
        select: { id: true },
      }),
    ]);
    await prisma.auditLogEntry.deleteMany({
      where: {
        recordId: {
          in: [
            ...miIds,
            ...[...standardBoms, ...dailyBoms, ...orders].map(({ id }) => id),
          ],
        },
      },
    });
    await removeMiRows(prisma, miIds);
    await prisma.order.deleteMany({
      where: { orderNumber: { in: orderNumbers } },
    });
    miIds = [];
    orderNumbers = [];
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { id: actorId } });
    await moduleRef?.close();
  });

  describe('a standard BOM registered late', () => {
    it('pins every daily BOM waiting for one, whatever its review, nothing else of them moving', async () => {
      const cable = await mi();
      const waiting = await Promise.all([
        dailyBom(cable, null),
        dailyBom(cable, null, {
          approvalStatus: 'approved',
          reviewedBy: 'رضایی',
          managementNote: 'تایید شد',
        }),
        dailyBom(cable, null, {
          approvalStatus: 'rejected',
          reviewedBy: 'رضایی',
          managementNote: 'وزن مس زیاد است',
        }),
      ]);

      const { id } = await registerStandardBom(cable);

      const after = await prisma.bom.findMany({
        where: { id: { in: waiting.map((bom) => bom.id) } },
      });
      expect(after.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual(
        waiting
          .map((bom) => ({ ...bom, standardBomId: id }))
          .toSorted((a, b) => a.id.localeCompare(b.id)),
      );
      expect(
        await prisma.auditLogEntry.count({
          where: { recordId: { in: waiting.map((bom) => bom.id) } },
        }),
      ).toBe(0);
    });

    it('never re-pins a daily BOM already pinned to an older one', async () => {
      const cable = await mi();
      const older = await seedStandardBom(prisma, cable);
      const pinned = await dailyBom(cable, older.id);

      await registerStandardBom(cable);

      expect(await pinOf(pinned.id)).toBe(older.id);
    });

    it("pins only its own MI's daily BOMs", async () => {
      const cable = await mi();
      const other = await mi();
      const othersWaiting = await dailyBom(other, null);

      await registerStandardBom(cable);

      expect(await pinOf(othersWaiting.id)).toBeNull();
    });
  });

  // Review Focus 1: registering takes the MI's row `FOR UPDATE`, so the two
  // run one after the other.
  it('leaves one current standard BOM after two registered for one MI at once, the waiting daily BOMs pinned to the first committed', async () => {
    const cable = await mi();
    const waiting = await dailyBom(cable, null);

    const registered = await Promise.all([
      registerStandardBom(cable),
      registerStandardBom(cable),
    ]);

    const rows = await prisma.standardBom.findMany({
      where: { manufacturingInstructionId: cable.id },
      select: { id: true, createdAt: true, registrationSequence: true },
    });
    expect(rows.map(({ id }) => id).toSorted(byText)).toEqual(
      registered.map(({ id }) => id).toSorted(byText),
    );
    const [firstCommitted] = rows.toSorted(
      (a, b) => a.registrationSequence - b.registrationSequence,
    );
    expect(await pinOf(waiting.id)).toBe(firstCommitted.id);
    const [newest] = rows.toSorted(
      (a, b) =>
        b.createdAt.getTime() - a.createdAt.getTime() ||
        b.registrationSequence - a.registrationSequence,
    );
    const read = await readMi(cable);
    expect(read.currentStandardBomId).toBe(newest.id);
    expect(read.standardBomCount).toBe(2);
  });

  // The daily BOM's registration holds the MI `FOR SHARE`, the standard
  // BOM's `FOR UPDATE`: whichever commits second sees the other.
  it('pins a daily BOM registered while the first standard BOM is, whichever commits first', async () => {
    const cable = await mi();
    const orderNumber = await orderFor(cable);

    const [dailyBomRegistered, standardBomRegistered] = await Promise.all([
      registerDailyBom(cable, orderNumber),
      registerStandardBom(cable),
    ]);

    expect(await pinOf(dailyBomRegistered.id)).toBe(standardBomRegistered.id);
  });

  // Review: editing a standard BOM holds its MI `FOR UPDATE`, as deleting
  // one does, so a daily BOM pinned to it meanwhile (its MI held
  // `FOR SHARE`, as registering one holds it) is seen by the edit's check —
  // never pinned to weights the edit then changes (#94).
  it('refuses an edit of a standard BOM a daily BOM is pinned to while the edit waits for its MI', async () => {
    const cable = await mi();
    const { id } = await registerStandardBom(cable);
    let edit: Promise<void> | undefined;

    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "manufacturing_instruction" WHERE "id" = ${cable.id} FOR SHARE`;
      await dailyBom(cable, id, undefined, tx);
      edit = execute(
        new EditStandardBomCommand(
          Identity.fromString(id),
          Role.Management,
          undefined,
          undefined,
          weightsOf(cable, 12),
        ),
      );
      // Settled or not, the edit has had the time to check and save.
      await new Promise((resolve) => setTimeout(resolve, 500));
    });

    await expect(edit).rejects.toBeInstanceOf(RecordHasDependents);
    const weights = await prisma.standardBomMaterial.findMany({
      where: { standardBomComponent: { standardBomId: id } },
      select: { weight: true },
    });
    expect(weights.map(({ weight }) => weight)).not.toContain(12);
  });

  it('keeps a pin written late when a daily BOM loaded before it is saved', async () => {
    const cable = await mi();
    const waiting = await dailyBom(cable, null);
    const loadedBefore = await boms.get(Identity.fromString(waiting.id));

    const { id } = await registerStandardBom(cable);
    loadedBefore.approve('رضایی');
    await boms.save(loadedBefore);

    const after = await prisma.bom.findUniqueOrThrow({
      where: { id: waiting.id },
    });
    expect(after.standardBomId).toBe(id);
    expect(after.approvalStatus).toBe('approved');
  });

  // Review Focus 2.
  it('deletes the only standard BOM no daily BOM is pinned to, leaving the waiting ones waiting for the next', async () => {
    const cable = await mi();
    const only = await seedStandardBom(prisma, cable);
    const waiting = await dailyBom(cable, null);

    await execute(new DeleteStandardBomCommand(Identity.fromString(only.id)));

    expect(
      await prisma.standardBom.findUnique({ where: { id: only.id } }),
    ).toBeNull();
    expect(await pinOf(waiting.id)).toBeNull();
    const afterDelete = await readMi(cable);
    expect(afterDelete.currentStandardBomId).toBeNull();

    const next = await registerStandardBom(cable);
    expect(await pinOf(waiting.id)).toBe(next.id);
  });

  describe("an MI's change and its audit entry (ADR 0007)", () => {
    it('commit together, the entry naming the actor', async () => {
      const cable = await mi();
      const miCode = `MI-${randomUUID()}`;

      await execute(recoded(cable, miCode));

      const edited = await readMi(cable);
      expect(edited.miCode).toBe(miCode);
      expect(
        await prisma.auditLogEntry.findMany({
          where: { recordId: cable.id },
          select: { recordType: true, action: true, actorId: true },
        }),
      ).toEqual([
        {
          recordType: 'ManufacturingInstruction',
          action: 'Edited',
          actorId,
        },
      ]);
    });

    it('roll back together when the entry cannot be written', async () => {
      const cable = await mi();
      jest
        .spyOn(auditLog, 'record')
        .mockRejectedValueOnce(new Error('audit store unavailable'));

      await expect(
        execute(recoded(cable, `MI-${randomUUID()}`)),
      ).rejects.toThrow('audit store unavailable');

      const kept = await readMi(cable);
      expect(kept.miCode).toBe(cable.miCode);
    });
  });

  // Review: two MIs given one MI code at once both pass the handler's
  // check; the unique index refuses the second, as the check would have.
  it('refuses an MI code another MI took past the check as mi-code-already-exists, changing nothing', async () => {
    const [taken, cable] = [await mi(), await mi()];
    jest.spyOn(mis, 'findByMiCode').mockResolvedValue(null);

    await expect(execute(recoded(cable, taken.miCode))).rejects.toBeInstanceOf(
      MiCodeAlreadyExists,
    );

    const kept = await readMi(cable);
    expect(kept.miCode).toBe(cable.miCode);
  });

  it("carries the System Admin's corrected standard length into the MI's daily BOMs, nothing else of them moving and none audited", async () => {
    const cable = await mi({ standardLength: 500 });
    const standardBom = await seedStandardBom(prisma, cable);
    const daily = await Promise.all([
      dailyBom(cable, standardBom.id, {
        approvalStatus: 'approved',
        reviewedBy: 'رضایی',
        managementNote: 'تایید شد',
      }),
      dailyBom(cable, null),
    ]);
    const other = await mi({ standardLength: 500 });
    const othersDailyBom = await dailyBom(other, null);

    await execute(
      new EditManufacturingInstructionCommand(
        Identity.fromString(cable.id),
        ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true),
        undefined,
        StandardLength.of(480),
      ),
    );

    const after = await prisma.bom.findMany({
      where: { id: { in: daily.map(({ id }) => id) } },
    });
    expect(after.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual(
      daily
        .map((bom) => ({ ...bom, standardLength: 480 }))
        .toSorted((a, b) => a.id.localeCompare(b.id)),
    );
    expect(
      await prisma.bom.findUniqueOrThrow({ where: { id: othersDailyBom.id } }),
    ).toEqual(othersDailyBom);
    expect(
      await prisma.auditLogEntry.count({
        where: { recordId: { in: daily.map(({ id }) => id) } },
      }),
    ).toBe(0);
  });

  it('reports standard BOMs by MI code, then in registration order, marking each MI’s current one', async () => {
    const run = randomUUID().slice(0, 8);
    const second = await mi({ miCode: `MI-${run}-B` });
    const first = await mi({ miCode: `MI-${run}-A` });
    const secondOld = await seedStandardBom(
      prisma,
      second,
      at('2026-01-01T08:00:00Z'),
    );
    const firstNew = await seedStandardBom(
      prisma,
      first,
      at('2026-03-01T08:00:00Z'),
    );
    const firstOld = await seedStandardBom(
      prisma,
      first,
      at('2026-01-01T08:00:00Z'),
    );
    // Registered in the same instant as `firstNew`, after it.
    const firstTied = await seedStandardBom(
      prisma,
      first,
      at('2026-03-01T08:00:00Z'),
    );

    const page = await queryBus.execute<
      ReportStandardBomsQuery,
      StandardBomReportPage
    >(
      new ReportStandardBomsQuery(
        1,
        50,
        undefined,
        undefined,
        undefined,
        undefined,
        [first.miCode, second.miCode],
      ),
    );

    expect(page.items.map(({ id, isCurrent }) => ({ id, isCurrent }))).toEqual([
      { id: firstOld.id, isCurrent: false },
      { id: firstNew.id, isCurrent: false },
      { id: firstTied.id, isCurrent: true },
      { id: secondOld.id, isCurrent: true },
    ]);
    expect(page.total).toBe(4);
  });

  // Reversing the product-name sort reverses the whole order, ties too.
  it('reads the report by product name descending as the ascending order reversed, MI codes and registrations included', async () => {
    const run = randomUUID().slice(0, 8);
    const named = (miCode: string, productName: string) =>
      mi({ miCode: `${run}-${miCode}`, productName: `${productName} ${run}` });
    const mis = [
      await named('1001', 'ب'),
      await named('1002', 'ب'),
      await named('1003', 'الف'),
      await named('1004', 'الف'),
    ];
    for (const each of mis) {
      await seedStandardBom(prisma, each);
    }
    const read = async (sortDir: 'asc' | 'desc') => {
      const page = await queryBus.execute<
        ReportStandardBomsQuery,
        StandardBomReportPage
      >(
        new ReportStandardBomsQuery(
          1,
          50,
          undefined,
          undefined,
          undefined,
          undefined,
          mis.map(({ miCode }) => miCode),
          'productName',
          sortDir,
        ),
      );
      return page.items.map(({ miCode }) => miCode.slice(run.length + 1));
    };

    const ascending = await read('asc');
    const descending = await read('desc');

    expect(ascending).toEqual(['1003', '1004', '1001', '1002']);
    expect(descending).toEqual(['1002', '1001', '1004', '1003']);
  });
});
