import { randomUUID } from 'node:crypto';

import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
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
import { StandardWeightRequired } from '@manufacturing-instructions/application/exceptions';
import { ManufacturingInstructionsModule } from '@manufacturing-instructions/infrastructure/manufacturing-instructions.module';
import { ConfigModule } from '@nestjs/config';
import { CommandBus, CqrsModule } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { EditProductCommand } from '@products/application/commands/edit-product/edit-product.command';
import { EditProductComponentInput } from '@products/application/commands/product-component.input';
import { ProductsModule } from '@products/infrastructure/products.module';
import { Request, Response } from 'express';

import { productRowAtRoot } from './support/product-tree-rows';

// Issue #136 against Postgres, through the app's real module graph (no HTTP):
// the System Admin's correction of a product's composition in use — a
// material added with a standard weight per standard BOM, a material or a
// component replaced — carried by each module's `CompositionChangePropagator`
// into its standard and daily BOMs in the edit's one transaction (the daily
// BOM's added line unmeasured), nothing else of those rows touched, with one
// audit entry on the product and none on the BOMs; a removal refused, and a
// missing standard weight rolling back everything. Every case uses fresh ids
// and names and deletes its own rows; nothing truncates.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';

describe("the System Admin's correction of a product's composition in use", () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;

  let actorId: string;
  let productIds: string[] = [];
  let standardBomIds: string[] = [];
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
   * A product «مغزی (مس)، روکش (PVC)», two standard BOMs of it (MI-100 at
   * 10/30 g, MI-200 at 12/32 g) and an approved, once-corrected daily BOM of
   * the first — written straight into each owning module's tables.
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
    const product = await prisma.product.create({
      data: {
        ...productRowAtRoot(`کابل NYY ${randomUUID()}`),
        components: {
          create: lines.map(({ materials, ...line }, position) => ({
            ...line,
            position,
            materials: {
              create: materials.map((entry, materialPosition) => ({
                ...entry,
                position: materialPosition,
              })),
            },
          })),
        },
      },
    });
    productIds.push(product.id);

    const standardBom = async (miCode: string, weights: number[]) => {
      const row = await prisma.manufacturingInstruction.create({
        data: {
          miCode: `${miCode}-${randomUUID()}`,
          brand: 'Legrand',
          standardLength: 305,
          active: true,
          productId: product.id,
          productName: product.name,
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
      standardBomIds.push(row.id);
      return row;
    };
    const mi100 = await standardBom('MI-100', [10, 30]);
    const mi200 = await standardBom('MI-200', [12, 32]);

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
        standardBomId: mi100.id,
        standardBomMiCode: mi100.miCode,
        brand: 'Legrand',
        productName: product.name,
        standardLength: 305,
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
      product,
      mi100,
      mi200,
      bom,
      core,
      sheath,
      copper,
      pvc,
      coreEntry: (
        ...extra: EditProductComponentInput['materials']
      ): EditProductComponentInput => ({
        id: core.componentId,
        name: core.name,
        materials: [{ id: copper.materialId, name: copper.name }, ...extra],
      }),
      sheathEntry: (): EditProductComponentInput => ({
        id: sheath.componentId,
        name: sheath.name,
        materials: [{ id: pvc.materialId, name: pvc.name }],
      }),
    };
  }

  function correct(
    productId: string,
    components: EditProductComponentInput[],
  ): Promise<unknown> {
    return asSystemAdmin(() =>
      commandBus.execute(
        new EditProductCommand(
          Identity.fromString(productId),
          Role.SystemAdmin,
          undefined,
          components,
          granted,
        ),
      ),
    );
  }

  /** A snapshot's composition as `position:component(material=weight,…)`. */
  async function standardBomLines(standardBomId: string) {
    const lines = await prisma.manufacturingInstructionComponent.findMany({
      where: { manufacturingInstructionId: standardBomId },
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

  async function productLines(productId: string) {
    const lines = await prisma.productComponent.findMany({
      where: { productId },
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
    await prisma.auditLogEntry.deleteMany({
      where: {
        recordId: { in: [...productIds, ...standardBomIds, ...bomIds] },
      },
    });
    await prisma.bom.deleteMany({ where: { id: { in: bomIds } } });
    await prisma.manufacturingInstruction.deleteMany({
      where: { id: { in: standardBomIds } },
    });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.component.deleteMany({ where: { id: { in: componentIds } } });
    await prisma.material.deleteMany({ where: { id: { in: materialIds } } });
    productIds = [];
    standardBomIds = [];
    bomIds = [];
    componentIds = [];
    materialIds = [];
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { id: actorId } });
    await moduleRef?.close();
  });

  it('adds a material to every standard BOM with its own weight, and to the daily BOM unmeasured, nothing else of them moving', async () => {
    const world = await nyyInUse();
    const tin = await material('قلع');

    await correct(world.product.id, [
      world.coreEntry({
        name: tin.name,
        standardWeights: [
          { standardBomId: world.mi100.id, weight: 20 },
          { standardBomId: world.mi200.id, weight: 25 },
        ],
      }),
      world.sheathEntry(),
    ]);

    const { core, sheath, copper, pvc } = world;
    expect(await productLines(world.product.id)).toEqual([
      `${core.componentId}(${copper.materialId},${tin.materialId})`,
      `${sheath.componentId}(${pvc.materialId})`,
    ]);
    expect(await standardBomLines(world.mi100.id)).toEqual([
      `0:${core.componentId}(${copper.materialId}=10,${tin.materialId}=20)`,
      `1:${sheath.componentId}(${pvc.materialId}=30)`,
    ]);
    expect(await standardBomLines(world.mi200.id)).toEqual([
      `0:${core.componentId}(${copper.materialId}=12,${tin.materialId}=25)`,
      `1:${sheath.componentId}(${pvc.materialId}=32)`,
    ]);
    expect(await dailyBomLines(world.bom.id)).toEqual([
      `0:${core.componentId}(${copper.materialId}=11,${tin.materialId}=null)`,
      `1:${sheath.componentId}(${pvc.materialId}=12)`,
    ]);

    const [mi100After, mi200After, bomAfter] = await Promise.all([
      prisma.manufacturingInstruction.findUniqueOrThrow({
        where: { id: world.mi100.id },
      }),
      prisma.manufacturingInstruction.findUniqueOrThrow({
        where: { id: world.mi200.id },
      }),
      prisma.bom.findUniqueOrThrow({ where: { id: world.bom.id } }),
    ]);
    expect(mi100After.updatedAt).toEqual(world.mi100.updatedAt);
    expect(mi200After.updatedAt).toEqual(world.mi200.updatedAt);
    expect(bomAfter).toMatchObject({
      updatedAt: world.bom.updatedAt,
      createdAt: world.bom.createdAt,
      registeredBy: 'نیکروش',
      approvalStatus: 'approved',
      reviewedBy: 'رضایی',
      managementNote: 'تایید شد',
      pendingReviewChanges: [],
      editHistory: world.bom.editHistory,
    });
  });

  it('is recorded as one edit of the product, and none of the standard or daily BOMs', async () => {
    const world = await nyyInUse();
    const tin = await material('قلع');

    await correct(world.product.id, [
      world.coreEntry({
        name: tin.name,
        standardWeights: [
          { standardBomId: world.mi100.id, weight: 20 },
          { standardBomId: world.mi200.id, weight: 25 },
        ],
      }),
      world.sheathEntry(),
    ]);

    expect(
      await auditEntriesOf(
        world.product.id,
        world.mi100.id,
        world.mi200.id,
        world.bom.id,
      ),
    ).toEqual([
      {
        recordType: 'Product',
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

    await correct(world.product.id, [
      {
        id: world.core.componentId,
        name: world.core.name,
        materials: [
          { replacesId: world.copper.materialId, name: aluminium.name },
        ],
      },
      world.sheathEntry(),
    ]);

    const { core } = world;
    expect(await standardBomLines(world.mi100.id)).toEqual([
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

    await correct(world.product.id, [
      {
        replacesId: world.core.componentId,
        name: conductor.name,
        materials: [{ id: world.copper.materialId, name: world.copper.name }],
      },
      world.sheathEntry(),
    ]);

    expect(await standardBomLines(world.mi200.id)).toEqual([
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

  it('refuses a removal, even by the System Admin with the flag, changing nothing', async () => {
    const world = await nyyInUse();
    const tin = await material('قلع');
    const before = {
      product: await productLines(world.product.id),
      mi100: await standardBomLines(world.mi100.id),
      bom: await dailyBomLines(world.bom.id),
    };

    await expect(
      correct(world.product.id, [
        world.coreEntry({
          name: tin.name,
          standardWeights: [
            { standardBomId: world.mi100.id, weight: 20 },
            { standardBomId: world.mi200.id, weight: 25 },
          ],
        }),
      ]),
    ).rejects.toBeInstanceOf(RecordHasDependents);

    expect({
      product: await productLines(world.product.id),
      mi100: await standardBomLines(world.mi100.id),
      bom: await dailyBomLines(world.bom.id),
    }).toEqual(before);
    expect(await auditEntriesOf(world.product.id)).toEqual([]);
  });

  it('rolls everything back when a standard BOM lacks a weight for the added material', async () => {
    const world = await nyyInUse();
    const tin = await material('قلع');
    const before = {
      product: await productLines(world.product.id),
      mi100: await standardBomLines(world.mi100.id),
      mi200: await standardBomLines(world.mi200.id),
      bom: await dailyBomLines(world.bom.id),
    };

    const refusal = await correct(world.product.id, [
      world.coreEntry({
        name: tin.name,
        standardWeights: [{ standardBomId: world.mi100.id, weight: 20 }],
      }),
      world.sheathEntry(),
    ]).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(StandardWeightRequired);
    expect((refusal as StandardWeightRequired).missing).toEqual([
      {
        miCode: world.mi200.miCode,
        componentName: world.core.name,
        materialName: tin.name,
      },
    ]);
    expect({
      product: await productLines(world.product.id),
      mi100: await standardBomLines(world.mi100.id),
      mi200: await standardBomLines(world.mi200.id),
      bom: await dailyBomLines(world.bom.id),
    }).toEqual(before);
    expect(
      await auditEntriesOf(
        world.product.id,
        world.mi100.id,
        world.mi200.id,
        world.bom.id,
      ),
    ).toEqual([]);
  });
});
