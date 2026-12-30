import { randomUUID } from 'node:crypto';

import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { BomsModule } from '@boms/infrastructure/boms.module';
import { RecordHasDependents } from '@framework/application';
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
import { EditStandardBomCommand } from '@manufacturing-instructions/application/commands/edit-standard-bom/edit-standard-bom.command';
import { StandardBomLineNotInMi } from '@manufacturing-instructions/domain/exceptions/standard-bom-line-not-in-mi.exception';
import { StandardBomWeightMissing } from '@manufacturing-instructions/domain/exceptions/standard-bom-weight-missing.exception';
import { ManufacturingInstructionsModule } from '@manufacturing-instructions/infrastructure/manufacturing-instructions.module';
import { ConfigModule } from '@nestjs/config';
import { CommandBus, CqrsModule } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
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

// Issue #126 against Postgres, through the app's real module graph (no HTTP),
// as ADR 0011 leaves it: the System Admin's correction of a standard BOM in
// use — its weights, description and active flag (the standard length is its
// MI's now) — saved with its one audit entry, its daily BOMs untouched; and
// weights for another set of lines, or a move to another MI, refused as any
// edit of a record in use, the System Admin too (a line its MI lacks is a 400
// only on a standard BOM nothing uses).
// Every case uses fresh ids and names and deletes its own rows; nothing
// truncates.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';

describe("the System Admin's correction of a standard BOM in use", () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;

  let adminId: string;
  let miIds: string[] = [];
  let bomIds: string[] = [];

  // Runs `work` the way a request does: through the real
  // ActorContextMiddleware, carrying a bearer token whose `sub` is the actor.
  function asSystemAdmin<T>(work: () => Promise<T>): Promise<T> {
    const request = {
      headers: { authorization: `Bearer ${jwt.sign({ sub: adminId })}` },
    } as unknown as Request;
    return new Promise<T>((resolve, reject) => {
      actorMiddleware.use(request, {} as Response, () => {
        work().then(resolve, reject);
      });
    });
  }

  const core = { componentId: randomUUID(), name: 'مغزی' };
  const sheath = { componentId: randomUUID(), name: 'روکش' };
  const copper = { materialId: randomUUID(), name: 'مسی' };
  const pvc = { materialId: randomUUID(), name: 'PVC' };

  /**
   * An MI «مغزی (مسی)، روکش (PVC)» of 500 and a standard BOM of it — مسی
   * weighing 100 and PVC 7 — written straight into the module's tables.
   */
  async function standardBom(): Promise<{
    mi: MiRow;
    id: string;
    updatedAt: Date;
  }> {
    const mi = await seedMi(prisma, {
      standardLength: 500,
      components: [
        { ...core, materials: [copper] },
        { ...sheath, materials: [pvc] },
      ],
    });
    miIds.push(mi.id);
    const { id } = await seedStandardBom(prisma, mi);
    await prisma.standardBomMaterial.updateMany({
      where: {
        materialId: copper.materialId,
        standardBomComponent: { standardBomId: id },
      },
      data: { weight: 100 },
    });
    await prisma.standardBomMaterial.updateMany({
      where: {
        materialId: pvc.materialId,
        standardBomComponent: { standardBomId: id },
      },
      data: { weight: 7 },
    });
    const { updatedAt } = await prisma.standardBom.update({
      where: { id },
      data: { description: 'شرح اولیه' },
    });
    return { mi, id, updatedAt };
  }

  /** A daily BOM pinned to `standard` under review state `review`. */
  async function dailyBomOf(
    standard: { mi: MiRow; id: string },
    review: {
      approvalStatus: string;
      reviewedBy?: string;
      managementNote?: string;
    },
  ) {
    const bom = await prisma.bom.create({
      data: {
        ...madeBy(standard.mi, standard.id),
        orderNumber: `ORD-${randomUUID()}`,
        trackingNumber: `TRK-${randomUUID()}`,
        registeredBy: 'نیکروش',
        ...review,
        editHistory: [
          {
            editedBy: 'نیکروش',
            editedAt: '2026-11-01T08:30:00.000Z',
            reason: 'اصلاح وزن',
            changes: [
              {
                field: 'materialWeight:مغزی:مسی',
                previousValue: '110',
                newValue: '111',
              },
            ],
          },
        ],
        components: {
          create: [
            {
              ...core,
              position: 0,
              materials: { create: [{ ...copper, weight: 111, position: 0 }] },
            },
            {
              ...sheath,
              position: 1,
              materials: { create: [{ ...pvc, weight: 8, position: 0 }] },
            },
          ],
        },
      },
    });
    bomIds.push(bom.id);
    return bom;
  }

  function dailyBomRow(id: string) {
    return prisma.bom.findUniqueOrThrow({
      where: { id },
      include: {
        components: {
          orderBy: { position: 'asc' },
          include: { materials: { orderBy: { position: 'asc' } } },
        },
      },
    });
  }

  function standardBomRow(id: string) {
    return prisma.standardBom.findUniqueOrThrow({
      where: { id },
      include: {
        components: {
          orderBy: { position: 'asc' },
          include: { materials: { orderBy: { position: 'asc' } } },
        },
      },
    });
  }

  function correction(
    standardBomId: string,
    weights = [
      {
        componentId: core.componentId,
        materialId: copper.materialId,
        weight: 105,
      },
      {
        componentId: sheath.componentId,
        materialId: pvc.materialId,
        weight: 7,
      },
    ],
    manufacturingInstructionId?: string,
  ) {
    return new EditStandardBomCommand(
      Identity.fromString(standardBomId),
      Role.SystemAdmin,
      'شرح اصلاح شده',
      false,
      weights,
      manufacturingInstructionId === undefined
        ? undefined
        : Identity.fromString(manufacturingInstructionId),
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
    jwt = moduleRef.get(JwtService, { strict: false });
    actorMiddleware = moduleRef.get(ActorContextMiddleware, { strict: false });

    adminId = randomUUID();
    await prisma.user.create({
      data: {
        id: adminId,
        name: `یاشار ${adminId}`,
        username: `integration-${adminId}`,
        passwordHash: UNUSABLE_HASH,
        role: Role.SystemAdmin,
      },
    });
  });

  afterEach(async () => {
    const standardBoms = await prisma.standardBom.findMany({
      where: { manufacturingInstructionId: { in: miIds } },
      select: { id: true },
    });
    await prisma.auditLogEntry.deleteMany({
      where: {
        recordId: { in: [...standardBoms.map(({ id }) => id), ...bomIds] },
      },
    });
    await prisma.bom.deleteMany({ where: { id: { in: bomIds } } });
    await removeMiRows(prisma, miIds);
    miIds = [];
    bomIds = [];
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { id: adminId } });
    await moduleRef?.close();
  });

  it('is saved, with one audit entry carrying each changed field and weight before and after', async () => {
    const corrected = await standardBom();
    await dailyBomOf(corrected, { approvalStatus: 'pending' });

    await asSystemAdmin(() => commandBus.execute(correction(corrected.id)));

    const stored = await standardBomRow(corrected.id);
    expect({
      manufacturingInstructionId: stored.manufacturingInstructionId,
      description: stored.description,
      active: stored.active,
      weights: stored.components.map(
        ({ name, materials }) => `${name}:${materials[0].weight}`,
      ),
    }).toEqual({
      manufacturingInstructionId: corrected.mi.id,
      description: 'شرح اصلاح شده',
      active: false,
      weights: ['مغزی:105', 'روکش:7'],
    });
    const entries = await prisma.auditLogEntry.findMany({
      where: { recordId: corrected.id },
      include: { changes: { orderBy: { position: 'asc' } } },
    });
    expect(
      entries.map(({ recordType, action, actorName, changes }) => ({
        recordType,
        action,
        actorName,
        changes: changes.map(({ field, previousValue, newValue }) => ({
          field,
          previousValue,
          newValue,
        })),
      })),
    ).toEqual([
      {
        recordType: 'StandardBom',
        action: 'Edited',
        actorName: `یاشار ${adminId}`,
        changes: [
          {
            field: 'description',
            previousValue: 'شرح اولیه',
            newValue: 'شرح اصلاح شده',
          },
          { field: 'active', previousValue: 'true', newValue: 'false' },
          {
            field: 'materialWeight:مغزی:مسی',
            previousValue: '100',
            newValue: '105',
          },
        ],
      },
    ]);
  });

  it('leaves its daily BOMs exactly as they were, none of them audited', async () => {
    const corrected = await standardBom();
    const daily = await Promise.all([
      dailyBomOf(corrected, {
        approvalStatus: 'approved',
        reviewedBy: 'رضایی',
        managementNote: 'تایید شد',
      }),
      dailyBomOf(corrected, {
        approvalStatus: 'rejected',
        reviewedBy: 'رضایی',
        managementNote: 'وزن مسی زیاد است',
      }),
      dailyBomOf(corrected, { approvalStatus: 'pending' }),
    ]);
    const before = await Promise.all(daily.map(({ id }) => dailyBomRow(id)));

    await asSystemAdmin(() => commandBus.execute(correction(corrected.id)));

    expect(await Promise.all(daily.map(({ id }) => dailyBomRow(id)))).toEqual(
      before,
    );
    expect(
      await prisma.auditLogEntry.count({
        where: { recordId: { in: daily.map(({ id }) => id) } },
      }),
    ).toBe(0);
  });

  // Weighing another set of lines changes its composition — never a
  // correction, so the System Admin gets the in-use refusal, naming the daily
  // BOM, before any line is checked.
  it.each([
    [
      'one line too many',
      [
        {
          componentId: core.componentId,
          materialId: copper.materialId,
          weight: 105,
        },
        {
          componentId: sheath.componentId,
          materialId: pvc.materialId,
          weight: 7,
        },
        {
          componentId: sheath.componentId,
          materialId: copper.materialId,
          weight: 1,
        },
      ],
    ],
    [
      'one line too few',
      [
        {
          componentId: core.componentId,
          materialId: copper.materialId,
          weight: 105,
        },
      ],
    ],
    ['no line at all', []],
  ])(
    'is refused as a record in use when it weighs %s, changing nothing anywhere',
    async (_label, weights) => {
      const corrected = await standardBom();
      const dailyBom = await dailyBomOf(corrected, {
        approvalStatus: 'pending',
      });
      const standardBomBefore = await standardBomRow(corrected.id);
      const dailyBomBefore = await dailyBomRow(dailyBom.id);

      const refusal: unknown = await asSystemAdmin(() =>
        commandBus.execute<EditStandardBomCommand, void>(
          correction(corrected.id, weights),
        ),
      ).catch((error: unknown) => error);

      expect(refusal).toBeInstanceOf(RecordHasDependents);
      expect((refusal as RecordHasDependents).dependents).toEqual([
        { kind: 'daily-bom', count: 1, names: [dailyBom.orderNumber] },
      ]);
      expect(await standardBomRow(corrected.id)).toEqual(standardBomBefore);
      expect(await dailyBomRow(dailyBom.id)).toEqual(dailyBomBefore);
      expect(
        await prisma.auditLogEntry.count({
          where: { recordId: { in: [corrected.id, dailyBom.id] } },
        }),
      ).toBe(0);
    },
  );

  it('is refused as a record in use when it weighs a material registered but in no line of its MI, under its first component', async () => {
    const corrected = await standardBom();
    const dailyBom = await dailyBomOf(corrected, { approvalStatus: 'pending' });
    const tin = await prisma.material.create({
      data: { name: `قلع ${randomUUID()}`, code: `RM-${randomUUID()}` },
    });

    const refusal: unknown = await asSystemAdmin(() =>
      commandBus.execute<EditStandardBomCommand, void>(
        correction(corrected.id, [
          {
            componentId: core.componentId,
            materialId: copper.materialId,
            weight: 100,
          },
          {
            componentId: sheath.componentId,
            materialId: pvc.materialId,
            weight: 7,
          },
          { componentId: core.componentId, materialId: tin.id, weight: 1 },
        ]),
      ),
    )
      .catch((error: unknown) => error)
      .finally(() => prisma.material.delete({ where: { id: tin.id } }));

    expect(refusal).toBeInstanceOf(RecordHasDependents);
    expect((refusal as RecordHasDependents).dependents).toEqual([
      { kind: 'daily-bom', count: 1, names: [dailyBom.orderNumber] },
    ]);
  });

  it('is refused for weighing no line at all when nothing uses it, naming every line it lacks', async () => {
    const unused = await standardBom();
    const before = await standardBomRow(unused.id);

    const refusal: unknown = await asSystemAdmin(() =>
      commandBus.execute<EditStandardBomCommand, void>(
        correction(unused.id, []),
      ),
    ).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(StandardBomWeightMissing);
    expect(await standardBomRow(unused.id)).toEqual(before);
  });

  it('is refused for a line its MI lacks when nothing uses it', async () => {
    const unused = await standardBom();

    await expect(
      asSystemAdmin(() =>
        commandBus.execute(
          correction(unused.id, [
            {
              componentId: core.componentId,
              materialId: copper.materialId,
              weight: 105,
            },
            {
              componentId: sheath.componentId,
              materialId: pvc.materialId,
              weight: 7,
            },
            {
              componentId: sheath.componentId,
              materialId: copper.materialId,
              weight: 1,
            },
          ]),
        ),
      ),
    ).rejects.toBeInstanceOf(StandardBomLineNotInMi);
  });

  it('is refused as a record in use when it moves the standard BOM to another MI, the System Admin too', async () => {
    const corrected = await standardBom();
    await dailyBomOf(corrected, { approvalStatus: 'pending' });
    const other = await seedMi(prisma);
    miIds.push(other.id);
    const before = await standardBomRow(corrected.id);

    await expect(
      asSystemAdmin(() =>
        commandBus.execute(correction(corrected.id, undefined, other.id)),
      ),
    ).rejects.toBeInstanceOf(RecordHasDependents);

    expect(await standardBomRow(corrected.id)).toEqual(before);
  });
});
