import { randomUUID } from 'node:crypto';

import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { ListDashboardProductsQuery } from '@boms/application/queries/list-dashboard-products/list-dashboard-products.query';
import { ProductDashboardSummary } from '@boms/application/queries/list-dashboard-products/product-dashboard-summary.read-model';
import { BomReportPage } from '@boms/application/queries/report-boms/bom-report.read-model';
import { ReportBomsQuery } from '@boms/application/queries/report-boms/report-boms.query';
import { BomsModule } from '@boms/infrastructure/boms.module';
import {
  ApplyToRelatedRecords,
  RecordHasDependents,
  UnitOfWork,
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
import { EditManufacturingInstructionCommand } from '@manufacturing-instructions/application/commands/edit-manufacturing-instruction/edit-manufacturing-instruction.command';
import { EditMiComponentInput } from '@manufacturing-instructions/application/commands/manufacturing-instruction-component.input';
import { GetManufacturingInstructionDependentsQuery } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction-dependents/get-manufacturing-instruction-dependents.query';
import { ManufacturingInstructionDependents } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction-dependents/manufacturing-instruction-dependents.read-model';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { StandardLength } from '@manufacturing-instructions/domain/value/standard-length.vo';
import { ManufacturingInstructionsModule } from '@manufacturing-instructions/infrastructure/manufacturing-instructions.module';
import { ConfigModule } from '@nestjs/config';
import { CommandBus, CqrsModule, QueryBus } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ProductsModule } from '@products/infrastructure/products.module';
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';
import { Request, Response } from 'express';

import { madeBy, removeMiRows, seedMi } from './support/mi-rows';
import { productRowAtRoot } from './support/product-tree-rows';

// Issue #147 against Postgres, through the app's real module graph (no
// HTTP): the System Admin's full correction of an MI in use — its MI code,
// its product, its standard length and a removed component in one edit —
// written with the MI and carried, in the edit's one transaction, into its
// standard BOMs (the removed line deleted), its daily BOMs (MI code and
// product rewritten, the removed line kept with its weight, review and
// `updated_at` untouched) and its order lines; the dashboard and the report
// then show the daily BOM under the new product; one audit entry, on the MI.
// A failure after the correction rolls all of it back. Every case uses
// fresh ids and names and deletes its own rows; nothing truncates.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';

describe("the System Admin's full correction of an MI in use (issue #147)", () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let queryBus: QueryBus;
  let unitOfWork: UnitOfWork;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;

  let actorId: string;
  let miIds: string[] = [];
  let productIds: string[] = [];
  let orderIds: string[] = [];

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

  async function product(name: string) {
    const row = await prisma.product.create({
      data: productRowAtRoot(`${name} ${randomUUID()}`),
    });
    productIds.push(row.id);
    return row;
  }

  /**
   * MI «مغزی (مس)، روکش (PVC)» of one product, a standard BOM of it (10/30
   * g), an order assigning it and an approved daily BOM of that order pinned
   * to the standard BOM — written straight into each owning module's tables.
   */
  async function miInUse() {
    const nyy = await product('کابل NYY');
    const core = {
      componentId: randomUUID(),
      name: 'مغزی',
      materials: [{ materialId: randomUUID(), name: 'مس' }],
    };
    const sheath = {
      componentId: randomUUID(),
      name: 'روکش',
      materials: [{ materialId: randomUUID(), name: 'PVC' }],
    };
    const lines = [core, sheath];
    const mi = await seedMi(prisma, {
      productId: nyy.id,
      productName: nyy.fullName as string,
      productCode: nyy.fullCode,
      components: lines,
    });
    miIds.push(mi.id);

    const standardBom = await prisma.standardBom.create({
      data: {
        manufacturingInstructionId: mi.id,
        active: true,
        components: {
          create: lines.map(({ materials, ...line }, position) => ({
            ...line,
            position,
            materials: {
              create: materials.map((entry) => ({
                ...entry,
                weight: position === 0 ? 10 : 30,
                position: 0,
              })),
            },
          })),
        },
      },
    });

    const orderNumber = `ORD-${randomUUID()}`;
    const order = await prisma.order.create({
      data: {
        orderNumber,
        miCodes: {
          create: [
            {
              manufacturingInstructionId: mi.id,
              miCode: mi.miCode,
              productId: nyy.id,
              productName: nyy.fullName as string,
              productCode: nyy.fullCode,
              position: 0,
            },
          ],
        },
      },
    });
    orderIds.push(order.id);

    const bom = await prisma.bom.create({
      data: {
        ...madeBy(mi, standardBom.id),
        orderNumber,
        trackingNumber: `TRK-${randomUUID()}`,
        registeredBy: 'نیکروش',
        approvalStatus: 'approved',
        reviewedBy: 'رضایی',
        managementNote: 'تایید شد',
        components: {
          create: lines.map(({ materials, ...line }, position) => ({
            ...line,
            position,
            materials: {
              create: materials.map((entry) => ({
                ...entry,
                weight: position === 0 ? 11 : 31,
                position: 0,
              })),
            },
          })),
        },
      },
    });
    return { mi, nyy, core, sheath, standardBom, order, bom };
  }

  type World = Awaited<ReturnType<typeof miInUse>>;

  /** MI-code, product, standard length and the sheath removed, in one edit. */
  function fullCorrection(
    world: World,
    productId: string,
    granted = ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true),
  ) {
    const coreOnly: EditMiComponentInput = {
      componentId: world.core.componentId,
      materials: [{ materialId: world.core.materials[0].materialId }],
    };
    return new EditManufacturingInstructionCommand(
      Identity.fromString(world.mi.id),
      granted,
      MiCode.fromString(`MI-${randomUUID()}`),
      StandardLength.of(500),
      Identity.fromString(productId),
      [coreOnly],
      [],
    );
  }

  async function standardBomLines(standardBomId: string) {
    const lines = await prisma.standardBomComponent.findMany({
      where: { standardBomId },
      orderBy: { position: 'asc' },
      include: { materials: { orderBy: { position: 'asc' } } },
    });
    return lines.map(
      ({ position, name, materials }) =>
        `${position}:${name}(${materials
          .map((line) => `${line.name}=${String(line.weight)}`)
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
      ({ position, name, materials }) =>
        `${position}:${name}(${materials
          .map((line) => `${line.name}=${String(line.weight)}`)
          .join(',')})`,
    );
  }

  /** Everything the correction may touch, as stored. */
  async function stateOf(world: World) {
    const [mi, bom, orderLines] = await Promise.all([
      prisma.manufacturingInstruction.findUniqueOrThrow({
        where: { id: world.mi.id },
      }),
      prisma.bom.findUniqueOrThrow({ where: { id: world.bom.id } }),
      prisma.orderMiCode.findMany({ where: { orderId: world.order.id } }),
    ]);
    return {
      mi: [mi.miCode, mi.productId, mi.productName, mi.standardLength],
      standardBom: await standardBomLines(world.standardBom.id),
      bom: {
        miCode: bom.miCode,
        productName: bom.productName,
        productCode: bom.productCode,
        standardLength: bom.standardLength,
        updatedAt: bom.updatedAt,
        approvalStatus: bom.approvalStatus,
        lines: await dailyBomLines(world.bom.id),
      },
      orderLines: orderLines.map((line) => [
        line.miCode,
        line.productId,
        line.productName,
        line.productCode,
      ]),
    };
  }

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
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
    unitOfWork = moduleRef.get(UnitOfWork, { strict: false });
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
    const boms = await prisma.bom.findMany({
      where: { manufacturingInstructionId: { in: miIds } },
      select: { id: true },
    });
    await prisma.auditLogEntry.deleteMany({
      where: {
        recordId: {
          in: [
            ...miIds,
            ...orderIds,
            ...standardBoms.map(({ id }) => id),
            ...boms.map(({ id }) => id),
          ],
        },
      },
    });
    await removeMiRows(prisma, miIds);
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    miIds = [];
    productIds = [];
    orderIds = [];
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { id: actorId } });
    await moduleRef?.close();
  });

  it('carries MI code, product, standard length and a removal into every snapshot, the daily BOM keeping the removed line and its review', async () => {
    const world = await miInUse();
    const flexible = await product('کابل افشان');
    const before = await stateOf(world);
    const command = fullCorrection(world, flexible.id);
    const miCode = (command.miCode as MiCode).asString();

    await asSystemAdmin(() => commandBus.execute(command));

    expect(await stateOf(world)).toEqual({
      mi: [miCode, flexible.id, flexible.fullName, 500],
      standardBom: ['0:مغزی(مس=10)'],
      bom: {
        ...before.bom,
        miCode,
        productName: flexible.fullName,
        productCode: flexible.fullCode,
        standardLength: 500,
      },
      orderLines: [[miCode, flexible.id, flexible.fullName, flexible.fullCode]],
    });
    expect(before.bom.lines).toEqual(['0:مغزی(مس=11)', '1:روکش(PVC=31)']);
  });

  it('shows the daily BOM under the new product on the dashboard and in the report', async () => {
    const world = await miInUse();
    const flexible = await product('کابل افشان');

    await asSystemAdmin(() =>
      commandBus.execute(fullCorrection(world, flexible.id)),
    );

    const dashboard = await queryBus.execute<
      ListDashboardProductsQuery,
      ProductDashboardSummary[]
    >(
      new ListDashboardProductsQuery({
        trackingNumber: world.bom.trackingNumber,
      }),
    );
    expect(dashboard.map((row) => row.productId)).toEqual([flexible.id]);
    const report = await queryBus.execute<ReportBomsQuery, BomReportPage>(
      new ReportBomsQuery(1, 10, {
        trackingNumbers: [world.bom.trackingNumber],
      }),
    );
    expect(report.items).toEqual([
      expect.objectContaining({
        productName: flexible.fullName,
        productCode: flexible.fullCode,
      }),
    ]);
  });

  it('is recorded as one edit of the MI, and none of the standard BOM, the daily BOM or the order', async () => {
    const world = await miInUse();
    const flexible = await product('کابل افشان');

    await asSystemAdmin(() =>
      commandBus.execute(fullCorrection(world, flexible.id)),
    );

    const entries = await prisma.auditLogEntry.findMany({
      where: {
        recordId: {
          in: [world.mi.id, world.standardBom.id, world.bom.id, world.order.id],
        },
      },
      include: { changes: { orderBy: { position: 'asc' } } },
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      recordType: 'ManufacturingInstruction',
      action: 'Edited',
    });
    expect(entries[0].changes.map(({ field }) => field)).toEqual(
      expect.arrayContaining(['miCode', 'productName', 'component']),
    );
    expect(
      entries[0].changes.find(
        ({ field, newValue }) => field === 'component' && newValue === '',
      )?.previousValue,
    ).toBe('روکش: PVC');
  });

  it('rolls the MI and every snapshot back together when its transaction fails', async () => {
    const world = await miInUse();
    const flexible = await product('کابل افشان');
    const before = await stateOf(world);

    await expect(
      asSystemAdmin(() =>
        unitOfWork.run(async () => {
          await commandBus.execute(fullCorrection(world, flexible.id));
          throw new Error('the transaction fails after the correction');
        }),
      ),
    ).rejects.toThrow('the transaction fails after the correction');

    expect(await stateOf(world)).toEqual(before);
  });

  it('refuses Management the same correction, changing nothing', async () => {
    const world = await miInUse();
    const flexible = await product('کابل افشان');
    const before = await stateOf(world);

    await expect(
      asSystemAdmin(() =>
        commandBus.execute(
          fullCorrection(
            world,
            flexible.id,
            ApplyToRelatedRecords.askedBy(Role.Management, true),
          ),
        ),
      ),
    ).rejects.toBeInstanceOf(RecordHasDependents);

    expect(await stateOf(world)).toEqual(before);
  });

  it('previews the standard BOM, the order and the daily BOM using it', async () => {
    const world = await miInUse();

    const preview = await queryBus.execute<
      GetManufacturingInstructionDependentsQuery,
      ManufacturingInstructionDependents
    >(
      new GetManufacturingInstructionDependentsQuery(
        Identity.fromString(world.mi.id),
      ),
    );

    expect(preview).toEqual({
      dependents: [
        { kind: 'standard-bom', count: 1, names: [world.mi.miCode] },
        { kind: 'order', count: 1, names: [world.order.orderNumber] },
        { kind: 'daily-bom', count: 1, names: [world.order.orderNumber] },
      ],
    });
  });
});
