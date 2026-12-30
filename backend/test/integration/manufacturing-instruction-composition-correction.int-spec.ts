import { randomUUID } from 'node:crypto';

import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { BomsModule } from '@boms/infrastructure/boms.module';
import { ApplyToRelatedRecords } from '@framework/application';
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
import { EditManufacturingInstructionCommand } from '@manufacturing-instructions/application/commands/edit-manufacturing-instruction/edit-manufacturing-instruction.command';
import {
  EditMiComponentInput,
  StandardWeightInput,
} from '@manufacturing-instructions/application/commands/manufacturing-instruction-component.input';
import { StandardWeightRequired } from '@manufacturing-instructions/application/exceptions';
import { ManufacturingInstructionsModule } from '@manufacturing-instructions/infrastructure/manufacturing-instructions.module';
import { ConfigModule } from '@nestjs/config';
import { CommandBus, CqrsModule } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ProductsModule } from '@products/infrastructure/products.module';
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';
import { Request, Response } from 'express';

import { madeBy, removeMiRows, seedMi } from './support/mi-rows';

// Issue #136 against Postgres as ADR 0011 leaves it, through the app's real
// module graph (no HTTP): the System Admin's correction of an MI's
// composition in use — a material added with a standard weight per standard
// BOM of the MI, a material or a component replaced — carried by each
// module's `CompositionChangePropagator` into its standard and daily BOMs in
// the edit's one transaction (the daily BOM's added line unmeasured),
// nothing else of those rows touched, with one audit entry on the MI and
// none on the BOMs; a removal (issue #147) deleting the line from the
// standard BOMs and keeping it in the daily BOM; and a missing standard
// weight rolling back everything. Every case uses fresh ids and names and deletes its own
// rows; nothing truncates.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';

describe("the System Admin's correction of an MI's composition in use", () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;

  let actorId: string;
  let miIds: string[] = [];
  let bomIds: string[] = [];
  let componentIds: string[] = [];
  let materialIds: string[] = [];

  const granted = ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true);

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

  /** A registered component or material, its name unique to this run. */
  async function component(name: string) {
    const row = await prisma.component.create({
      data: { name: `${name} ${randomUUID()}` },
    });
    componentIds.push(row.id);
    return { componentId: row.id, name: row.name };
  }

  async function material(name: string) {
    const row = await prisma.material.create({
      data: { name: `${name} ${randomUUID()}`, code: `RM-${randomUUID()}` },
    });
    materialIds.push(row.id);
    return { materialId: row.id, name: row.name };
  }

  /**
   * An MI «مغزی (مس)، روکش (PVC)», two standard BOMs of it (the older at
   * 10/30 g, the newer at 12/32 g) and an approved, once-corrected daily BOM
   * pinned to the older — written straight into each owning module's tables.
   */
  async function nyyInUse() {
    const core = await component('مغزی');
    const sheath = await component('روکش');
    const copper = await material('مس');
    const pvc = await material('PVC');
    const lines = [
      { ...core, materials: [copper] },
      { ...sheath, materials: [pvc] },
    ];
    const mi = await seedMi(prisma, { components: lines });
    miIds.push(mi.id);

    const standardBom = async (registeredAt: string, weights: number[]) =>
      prisma.standardBom.create({
        data: {
          manufacturingInstructionId: mi.id,
          active: true,
          createdAt: new Date(registeredAt),
          components: {
            create: lines.map(({ materials, ...line }, position) => ({
              ...line,
              position,
              materials: {
                create: materials.map((entry, materialPosition) => ({
                  ...entry,
                  weight: weights[position],
                  position: materialPosition,
                })),
              },
            })),
          },
        },
      });
    const older = await standardBom('2026-01-01T08:00:00.000Z', [10, 30]);
    const newer = await standardBom('2026-02-01T08:00:00.000Z', [12, 32]);

    const editHistory = [
      {
        editedBy: 'نیکروش',
        editedAt: '2026-11-01T06:30:00.000Z',
        reason: 'اصلاح ثبت',
        changes: ['شماره ردیابی از TRK-1 به TRK-2 تغییر کرد'],
      },
    ];
    const bom = await prisma.bom.create({
      data: {
        ...madeBy(mi, older.id),
        orderNumber: `ORD-${randomUUID()}`,
        trackingNumber: `TRK-${randomUUID()}`,
        registeredBy: 'نیکروش',
        approvalStatus: 'approved',
        reviewedBy: 'رضایی',
        managementNote: 'تایید شد',
        editHistory,
        components: {
          create: lines.map(({ materials, ...line }, position) => ({
            ...line,
            position,
            materials: {
              create: materials.map((entry, materialPosition) => ({
                ...entry,
                weight: 11 + position,
                position: materialPosition,
              })),
            },
          })),
        },
      },
    });
    bomIds.push(bom.id);
    return {
      mi,
      older,
      newer,
      bom,
      core,
      sheath,
      copper,
      pvc,
      coreEntry: (...extra: string[]): EditMiComponentInput => ({
        componentId: core.componentId,
        materials: [copper.materialId, ...extra].map((materialId) => ({
          materialId,
        })),
      }),
      sheathEntry: (): EditMiComponentInput => ({
        componentId: sheath.componentId,
        materials: [{ materialId: pvc.materialId }],
      }),
    };
  }

  function correct(
    miId: string,
    components: EditMiComponentInput[],
    standardWeights: StandardWeightInput[] = [],
  ): Promise<unknown> {
    return asSystemAdmin(() =>
      commandBus.execute(
        new EditManufacturingInstructionCommand(
          Identity.fromString(miId),
          granted,
          undefined,
          undefined,
          undefined,
          components,
          standardWeights,
        ),
      ),
    );
  }

  /** A composition as `position:component(material=weight,…)`. */
  async function standardBomLines(standardBomId: string) {
    const lines = await prisma.standardBomComponent.findMany({
      where: { standardBomId },
      orderBy: { position: 'asc' },
      include: { materials: { orderBy: { position: 'asc' } } },
    });
    return lines.map(
      ({ position, componentId, materials }) =>
        `${position}:${componentId}(${materials
          .map((line) => `${line.materialId}=${String(line.weight)}`)
          .join(',')})`,
    );
  }

  async function dailyBomLines(bomId: string) {
    const lines = await prisma.bomComponent.findMany({
      where: { bomId },
      orderBy: { position: 'asc' },
      include: { materials: { orderBy: { position: 'asc' } } },
    });
    return lines.map(
      ({ position, componentId, materials }) =>
        `${position}:${componentId}(${materials
          .map((line) => `${line.materialId}=${String(line.weight)}`)
          .join(',')})`,
    );
  }

  async function miLines(manufacturingInstructionId: string) {
    const lines = await prisma.manufacturingInstructionComponent.findMany({
      where: { manufacturingInstructionId },
      orderBy: { position: 'asc' },
      include: { materials: { orderBy: { position: 'asc' } } },
    });
    return lines.map(
      ({ componentId, materials }) =>
        `${componentId}(${materials.map((line) => line.materialId).join(',')})`,
    );
  }

  async function auditEntriesOf(...recordIds: string[]) {
    const entries = await prisma.auditLogEntry.findMany({
      where: { recordId: { in: recordIds } },
      include: { changes: { orderBy: { position: 'asc' } } },
    });
    return entries.map(({ recordType, action, changes }) => ({
      recordType,
      action,
      changes: changes.map(({ field, previousValue, newValue }) => ({
        field,
        previousValue,
        newValue,
      })),
    }));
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
    const standardBoms = await prisma.standardBom.findMany({
      where: { manufacturingInstructionId: { in: miIds } },
      select: { id: true },
    });
    await prisma.auditLogEntry.deleteMany({
      where: {
        recordId: {
          in: [...miIds, ...standardBoms.map(({ id }) => id), ...bomIds],
        },
      },
    });
    await prisma.bom.deleteMany({ where: { id: { in: bomIds } } });
    await removeMiRows(prisma, miIds);
    await prisma.component.deleteMany({ where: { id: { in: componentIds } } });
    await prisma.material.deleteMany({ where: { id: { in: materialIds } } });
    miIds = [];
    bomIds = [];
    componentIds = [];
    materialIds = [];
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { id: actorId } });
    await moduleRef?.close();
  });

  function tinWeighed(
    world: Awaited<ReturnType<typeof nyyInUse>>,
    tinId: string,
    standardBoms: { id: string; weight: number }[],
  ): StandardWeightInput[] {
    return standardBoms.map(({ id, weight }) => ({
      standardBomId: id,
      componentId: world.core.componentId,
      materialId: tinId,
      weight,
    }));
  }

  it('adds a material to every standard BOM with its own weight, and to the daily BOM unmeasured, nothing else of them moving', async () => {
    const world = await nyyInUse();
    const tin = await material('قلع');

    await correct(
      world.mi.id,
      [world.coreEntry(tin.materialId), world.sheathEntry()],
      tinWeighed(world, tin.materialId, [
        { id: world.older.id, weight: 20 },
        { id: world.newer.id, weight: 25 },
      ]),
    );

    const { core, sheath, copper, pvc } = world;
    expect(await miLines(world.mi.id)).toEqual([
      `${core.componentId}(${copper.materialId},${tin.materialId})`,
      `${sheath.componentId}(${pvc.materialId})`,
    ]);
    expect(await standardBomLines(world.older.id)).toEqual([
      `0:${core.componentId}(${copper.materialId}=10,${tin.materialId}=20)`,
      `1:${sheath.componentId}(${pvc.materialId}=30)`,
    ]);
    expect(await standardBomLines(world.newer.id)).toEqual([
      `0:${core.componentId}(${copper.materialId}=12,${tin.materialId}=25)`,
      `1:${sheath.componentId}(${pvc.materialId}=32)`,
    ]);
    expect(await dailyBomLines(world.bom.id)).toEqual([
      `0:${core.componentId}(${copper.materialId}=11,${tin.materialId}=null)`,
      `1:${sheath.componentId}(${pvc.materialId}=12)`,
    ]);

    const [olderAfter, newerAfter, bomAfter] = await Promise.all([
      prisma.standardBom.findUniqueOrThrow({ where: { id: world.older.id } }),
      prisma.standardBom.findUniqueOrThrow({ where: { id: world.newer.id } }),
      prisma.bom.findUniqueOrThrow({ where: { id: world.bom.id } }),
    ]);
    expect(olderAfter.updatedAt).toEqual(world.older.updatedAt);
    expect(newerAfter.updatedAt).toEqual(world.newer.updatedAt);
    expect(bomAfter).toMatchObject({
      updatedAt: world.bom.updatedAt,
      createdAt: world.bom.createdAt,
      standardBomId: world.older.id,
      registeredBy: 'نیکروش',
      approvalStatus: 'approved',
      reviewedBy: 'رضایی',
      managementNote: 'تایید شد',
      pendingReviewChanges: [],
      editHistory: world.bom.editHistory,
    });
  });

  it('is recorded as one edit of the MI, and none of the standard or daily BOMs', async () => {
    const world = await nyyInUse();
    const tin = await material('قلع');

    await correct(
      world.mi.id,
      [world.coreEntry(tin.materialId), world.sheathEntry()],
      tinWeighed(world, tin.materialId, [
        { id: world.older.id, weight: 20 },
        { id: world.newer.id, weight: 25 },
      ]),
    );

    expect(
      await auditEntriesOf(
        world.mi.id,
        world.older.id,
        world.newer.id,
        world.bom.id,
      ),
    ).toEqual([
      {
        recordType: 'ManufacturingInstruction',
        action: 'Edited',
        changes: [
          {
            field: 'component',
            previousValue: `${world.core.name}: ${world.copper.name}`,
            newValue: `${world.core.name}: ${world.copper.name}، ${tin.name}`,
          },
        ],
      },
    ]);
  });

  it('replaces a material in place everywhere, the weights kept', async () => {
    const world = await nyyInUse();
    const aluminium = await material('آلومینیوم');

    await correct(world.mi.id, [
      {
        componentId: world.core.componentId,
        materials: [
          {
            materialId: aluminium.materialId,
            replacesMaterialId: world.copper.materialId,
          },
        ],
      },
      world.sheathEntry(),
    ]);

    const { core } = world;
    expect(await standardBomLines(world.older.id)).toEqual([
      `0:${core.componentId}(${aluminium.materialId}=10)`,
      `1:${world.sheath.componentId}(${world.pvc.materialId}=30)`,
    ]);
    expect(await dailyBomLines(world.bom.id)).toEqual([
      `0:${core.componentId}(${aluminium.materialId}=11)`,
      `1:${world.sheath.componentId}(${world.pvc.materialId}=12)`,
    ]);
    const renamed = await prisma.bomMaterial.findFirstOrThrow({
      where: {
        materialId: aluminium.materialId,
        bomComponent: { bomId: world.bom.id },
      },
    });
    expect(renamed.name).toBe(aluminium.name);
  });

  it('replaces a component in place everywhere, its materials and weights kept', async () => {
    const world = await nyyInUse();
    const conductor = await component('هادی');

    await correct(world.mi.id, [
      {
        componentId: conductor.componentId,
        replacesComponentId: world.core.componentId,
        materials: [{ materialId: world.copper.materialId }],
      },
      world.sheathEntry(),
    ]);

    expect(await standardBomLines(world.newer.id)).toEqual([
      `0:${conductor.componentId}(${world.copper.materialId}=12)`,
      `1:${world.sheath.componentId}(${world.pvc.materialId}=32)`,
    ]);
    expect(await dailyBomLines(world.bom.id)).toEqual([
      `0:${conductor.componentId}(${world.copper.materialId}=11)`,
      `1:${world.sheath.componentId}(${world.pvc.materialId}=12)`,
    ]);
    const renamed = await prisma.bomComponent.findFirstOrThrow({
      where: { bomId: world.bom.id, componentId: conductor.componentId },
    });
    expect(renamed.name).toBe(conductor.name);
  });

  // Issue #147: a removal is the System Admin's too — the standard BOMs
  // mirror the MI and lose the line, the daily BOM keeps it, weight and
  // review and all.
  it('removes a component from every standard BOM, the daily BOM keeping it with its weight', async () => {
    const world = await nyyInUse();

    await correct(world.mi.id, [world.coreEntry()]);

    const { core, sheath, copper, pvc } = world;
    expect(await miLines(world.mi.id)).toEqual([
      `${core.componentId}(${copper.materialId})`,
    ]);
    expect(await standardBomLines(world.older.id)).toEqual([
      `0:${core.componentId}(${copper.materialId}=10)`,
    ]);
    expect(await standardBomLines(world.newer.id)).toEqual([
      `0:${core.componentId}(${copper.materialId}=12)`,
    ]);
    expect(await dailyBomLines(world.bom.id)).toEqual([
      `0:${core.componentId}(${copper.materialId}=11)`,
      `1:${sheath.componentId}(${pvc.materialId}=12)`,
    ]);
    const bomAfter = await prisma.bom.findUniqueOrThrow({
      where: { id: world.bom.id },
    });
    expect(bomAfter).toMatchObject({
      updatedAt: world.bom.updatedAt,
      approvalStatus: 'approved',
      reviewedBy: 'رضایی',
    });
    expect(await auditEntriesOf(world.mi.id)).toEqual([
      {
        recordType: 'ManufacturingInstruction',
        action: 'Edited',
        changes: [
          {
            field: 'component',
            previousValue: `${sheath.name}: ${pvc.name}`,
            newValue: '',
          },
        ],
      },
    ]);
  });

  it('rolls everything back when a standard BOM lacks a weight for the added material', async () => {
    const world = await nyyInUse();
    const tin = await material('قلع');
    const before = {
      mi: await miLines(world.mi.id),
      older: await standardBomLines(world.older.id),
      newer: await standardBomLines(world.newer.id),
      bom: await dailyBomLines(world.bom.id),
    };

    const refusal = await correct(
      world.mi.id,
      [world.coreEntry(tin.materialId), world.sheathEntry()],
      tinWeighed(world, tin.materialId, [{ id: world.older.id, weight: 20 }]),
    ).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(StandardWeightRequired);
    expect((refusal as StandardWeightRequired).missing).toEqual([
      {
        standardBomId: world.newer.id,
        registeredAt: world.newer.createdAt.toISOString(),
        componentName: world.core.name,
        materialName: tin.name,
      },
    ]);
    expect({
      mi: await miLines(world.mi.id),
      older: await standardBomLines(world.older.id),
      newer: await standardBomLines(world.newer.id),
      bom: await dailyBomLines(world.bom.id),
    }).toEqual(before);
    expect(
      await auditEntriesOf(
        world.mi.id,
        world.older.id,
        world.newer.id,
        world.bom.id,
      ),
    ).toEqual([]);
  });
});
