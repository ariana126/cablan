import { randomUUID } from 'node:crypto';

import { DeleteBomCommand } from '@boms/application/commands/delete-bom/delete-bom.command';
import { BomReportRepository } from '@boms/application/service/bom-report.repository';
import { Bom } from '@boms/domain/bom.aggregate';
import { BomRepository } from '@boms/domain/service/bom.repository';
import { BomComponentLine } from '@boms/domain/value/bom-component-line.vo';
import { BomEditContext } from '@boms/domain/value/bom-edit-context.vo';
import { BomEditSource } from '@boms/domain/value/bom-edit-source';
import { BomEditor } from '@boms/domain/value/bom-editor.vo';
import { BomMaterialLine } from '@boms/domain/value/bom-material-line.vo';
import { MiClone } from '@boms/domain/value/mi-clone';
import { OrderNumber } from '@boms/domain/value/order-number.vo';
import { SampleLength } from '@boms/domain/value/sample-length.vo';
import { TrackingNumber } from '@boms/domain/value/tracking-number.vo';
import { Weight } from '@boms/domain/value/weight.vo';
import { BomsModule } from '@boms/infrastructure/boms.module';
import { RecordHasDependents } from '@framework/application';
import { DisplayNameProvider, Identity, Role } from '@framework/domain';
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
import { DeleteUserCommand } from '@identity/application/commands/delete-user/delete-user.command';
import { UpdateUserCommand } from '@identity/application/commands/update-user/update-user.command';
import { IdentityModule } from '@identity/infrastructure/identity.module';
import { AddPmPlanItemCommand } from '@maintenance/application/commands/add-pm-plan-item/add-pm-plan-item.command';
import { DeactivatePmPlanItemCommand } from '@maintenance/application/commands/deactivate-pm-plan-item/deactivate-pm-plan-item.command';
import { EditMaintenanceActivityCommand } from '@maintenance/application/commands/edit-maintenance-activity/edit-maintenance-activity.command';
import { RecordMaintenanceExecutionCommand } from '@maintenance/application/commands/record-maintenance-execution/record-maintenance-execution.command';
import { RegisterEquipmentCommand } from '@maintenance/application/commands/register-equipment/register-equipment.command';
import { RegisterMaintenanceActivityCommand } from '@maintenance/application/commands/register-maintenance-activity/register-maintenance-activity.command';
import { RenameEquipmentCommand } from '@maintenance/application/commands/rename-equipment/rename-equipment.command';
import { MaintenanceExecutionRepository } from '@maintenance/domain/service/maintenance-execution.repository';
import { ActivitySpecialty } from '@maintenance/domain/value/activity-specialty.vo';
import { CalendarDate } from '@maintenance/domain/value/calendar-date.vo';
import { EquipmentName } from '@maintenance/domain/value/equipment-name.vo';
import { IntervalUnit } from '@maintenance/domain/value/interval-unit';
import { MaintenanceActivityName } from '@maintenance/domain/value/maintenance-activity-name.vo';
import { MaintenanceModule } from '@maintenance/infrastructure/maintenance.module';
import { EditStandardBomCommand } from '@manufacturing-instructions/application/commands/edit-standard-bom/edit-standard-bom.command';
import { ManufacturingInstructionsModule } from '@manufacturing-instructions/infrastructure/manufacturing-instructions.module';
import { ConfigModule } from '@nestjs/config';
import { CommandBus, CqrsModule } from '@nestjs/cqrs';
import { Test, TestingModule } from '@nestjs/testing';
import { DeleteMaterialCommand } from '@products/application/commands/delete-material/delete-material.command';
import { DeleteProductCommand } from '@products/application/commands/delete-product/delete-product.command';
import { EditComponentCommand } from '@products/application/commands/edit-component/edit-component.command';
import { Component } from '@products/domain/component.aggregate';
import { Material } from '@products/domain/material.aggregate';
import { ComponentRepository } from '@products/domain/service/component.repository';
import { MaterialRepository } from '@products/domain/service/material.repository';
import { ComponentName } from '@products/domain/value/component-name.vo';
import { MaterialCode } from '@products/domain/value/material-code.vo';
import { MaterialName } from '@products/domain/value/material-name.vo';
import { ProductsModule } from '@products/infrastructure/products.module';
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';

import {
  madeBy,
  MiRow,
  removeMiRows,
  seedMi,
  seedStandardBom,
} from './support/mi-rows';
import { productRowAtRoot } from './support/product-tree-rows';

// Issue #94 against Postgres: a record another record references can be
// neither edited nor deleted, whichever module holds the reference. The
// protected records live upstream of their referrers (`boms` →
// `manufacturing-instructions` → `products`), so each refusal here is
// answered by another module's `DependentsProbe`, reading its own tables,
// through the framework's `RecordDependencies` — the app's real module graph,
// no HTTP. It also pins that deleting a user, or changing their role, leaves
// every history record naming them as it was: those names are snapshots.
// Every case uses fresh ids and names and deletes its own rows; nothing
// truncates. No actor is in context, so no audit entry is written.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';

function refusalOf(work: Promise<unknown>): Promise<RecordHasDependents> {
  return work.then(
    () => {
      throw new Error('expected the record to be locked');
    },
    (error: unknown) => {
      expect(error).toBeInstanceOf(RecordHasDependents);
      return error as RecordHasDependents;
    },
  );
}

const DAILY_BOM_MI = MiClone.of({
  manufacturingInstructionId: Identity.new(),
  miCode: 'MI',
  productName: 'کابل',
  productCode: 'P-1',
  standardLength: 305,
});

function dailyBom(orderNumber: string, registeredBy = 'نیکروش'): Bom {
  return Bom.registerUnsampled(
    DAILY_BOM_MI,
    Identity.new(),
    OrderNumber.fromString(orderNumber),
    TrackingNumber.fromString(`TRK-${randomUUID()}`),
    undefined,
    registeredBy,
    [
      BomComponentLine.of(Identity.new(), 'مغزی', [
        BomMaterialLine.of(Identity.new(), 'مس', Weight.ofGrams(12)),
      ]),
    ],
  );
}

describe('record dependencies: a referenced record is locked', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let materials: MaterialRepository;
  let components: ComponentRepository;
  let boms: BomRepository;
  let bomReports: BomReportRepository;
  let executions: MaintenanceExecutionRepository;
  let displayNames: DisplayNameProvider;

  let materialIds: string[] = [];
  let componentIds: string[] = [];
  let productIds: string[] = [];
  let miIds: string[] = [];
  let bomIds: string[] = [];
  let equipmentIds: string[] = [];
  let activityIds: string[] = [];
  let userIds: string[] = [];

  function execute<T = void>(command: object): Promise<T> {
    return commandBus.execute(command);
  }

  async function registeredMaterial(): Promise<Material> {
    const material = Material.register(
      MaterialName.fromString(`مس ${randomUUID()}`),
      MaterialCode.fromString(`INT-${randomUUID()}`),
    );
    materialIds.push(material.id.asString());
    await materials.save(material);
    return material;
  }

  async function registeredComponent(): Promise<Component> {
    const component = Component.register(
      ComponentName.fromString(`مغزی ${randomUUID()}`),
    );
    componentIds.push(component.id.asString());
    await components.save(component);
    return component;
  }

  // The referencing records, written straight into each owning module's
  // tables — the probes read rows, whichever path wrote them. Since ADR 0011
  // the recipe is the MI's: a product holds no composition, its MI does.
  async function productNamed(name = `کابل ${randomUUID()}`): Promise<string> {
    const { id } = await prisma.product.create({
      data: productRowAtRoot(name),
    });
    productIds.push(id);
    return id;
  }

  async function miOf(
    productId: string,
    componentId: string,
    materialId: string,
    miCode = `MI-${randomUUID()}`,
  ): Promise<MiRow> {
    const mi = await seedMi(prisma, {
      miCode,
      productId,
      productName: 'کابل',
      components: [
        {
          componentId,
          name: 'مغزی',
          materials: [{ materialId, name: 'مس' }],
        },
      ],
    });
    miIds.push(mi.id);
    return mi;
  }

  async function standardBomOf(mi: MiRow): Promise<string> {
    const { id } = await seedStandardBom(prisma, mi, { grams: 12 });
    return id;
  }

  async function dailyBomOf(
    mi: MiRow,
    standardBomId: string | null,
    orderNumber = `ORD-${randomUUID()}`,
  ): Promise<string> {
    const [line] = mi.components;
    const { id } = await prisma.bom.create({
      data: {
        ...madeBy(mi, standardBomId),
        orderNumber,
        trackingNumber: `TRK-${randomUUID()}`,
        registeredBy: 'نیکروش',
        components: {
          create: [
            {
              componentId: line.componentId,
              name: line.name,
              materials: {
                create: line.materials.map(({ materialId, name }) => ({
                  materialId,
                  name,
                  weight: 12,
                })),
              },
            },
          ],
        },
      },
    });
    bomIds.push(id);
    return id;
  }

  async function savedBom(bom: Bom): Promise<Bom> {
    bomIds.push(bom.id.asString());
    await boms.save(bom);
    return bom;
  }

  async function registeredEquipment(): Promise<string> {
    const { id } = await execute<{ id: string }>(
      new RegisterEquipmentCommand(
        EquipmentName.fromString(`پرس ${randomUUID()}`),
      ),
    );
    equipmentIds.push(id);
    return id;
  }

  async function registeredActivity(): Promise<string> {
    const { id } = await execute<{ id: string }>(
      new RegisterMaintenanceActivityCommand(
        MaintenanceActivityName.fromString(`تعویض روغن ${randomUUID()}`),
        ActivitySpecialty.mechanical(),
      ),
    );
    activityIds.push(id);
    return id;
  }

  async function planItemOf(
    equipmentId: string,
    activityId: string,
  ): Promise<string> {
    const { id } = await execute<{ id: string }>(
      new AddPmPlanItemCommand(
        Identity.fromString(equipmentId),
        Identity.fromString(activityId),
        7,
        IntervalUnit.Days,
        CalendarDate.fromString('2026-07-01'),
      ),
    );
    return id;
  }

  async function user(role: Role): Promise<string> {
    const id = randomUUID();
    await prisma.user.create({
      data: {
        id,
        name: `مسلمی ${id}`,
        username: `integration-${id}`,
        passwordHash: UNUSABLE_HASH,
        role,
      },
    });
    userIds.push(id);
    return id;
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
        MaintenanceModule,
      ],
    }).compile();
    await moduleRef.init();

    prisma = moduleRef.get(PrismaService, { strict: false });
    commandBus = moduleRef.get(CommandBus, { strict: false });
    materials = moduleRef.get(MaterialRepository, { strict: false });
    components = moduleRef.get(ComponentRepository, { strict: false });
    boms = moduleRef.get(BomRepository, { strict: false });
    bomReports = moduleRef.get(BomReportRepository, { strict: false });
    executions = moduleRef.get(MaintenanceExecutionRepository, {
      strict: false,
    });
    displayNames = moduleRef.get(DisplayNameProvider, { strict: false });
  });

  afterEach(async () => {
    await prisma.bom.deleteMany({ where: { id: { in: bomIds } } });
    await removeMiRows(prisma, miIds);
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.component.deleteMany({ where: { id: { in: componentIds } } });
    await prisma.material.deleteMany({ where: { id: { in: materialIds } } });
    await prisma.maintenanceExecution.deleteMany({
      where: { equipmentId: { in: equipmentIds } },
    });
    await prisma.equipment.deleteMany({ where: { id: { in: equipmentIds } } });
    await prisma.maintenanceActivity.deleteMany({
      where: { id: { in: activityIds } },
    });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    materialIds = [];
    componentIds = [];
    productIds = [];
    miIds = [];
    bomIds = [];
    equipmentIds = [];
    activityIds = [];
    userIds = [];
  });

  afterAll(async () => {
    await moduleRef?.close();
  });

  it("refuses deleting a material that another module's records use, naming each, and allows it once they are gone", async () => {
    const material = await registeredMaterial();
    const component = await registeredComponent();
    const productId = await productNamed();
    const miCode = `MI-100-${randomUUID()}`;
    const mi = await miOf(
      productId,
      component.id.asString(),
      material.id.asString(),
      miCode,
    );
    const standardBomId = await standardBomOf(mi);
    const orderNumber = `ORD-${randomUUID()}`;
    const bomId = await dailyBomOf(mi, standardBomId, orderNumber);

    const refusal = await refusalOf(
      execute(new DeleteMaterialCommand(material.id)),
    );

    expect(refusal.reference).toEqual({
      type: 'Material',
      id: material.id.asString(),
    });
    // ADR 0011: the MI holds the recipe; its standard BOM's lines mirror it
    // and are no reference of their own.
    expect(refusal.dependents.map((dependent) => dependent.kind)).toEqual([
      'manufacturing-instruction',
      'daily-bom',
    ]);
    expect(refusal.dependents[0]).toEqual({
      kind: 'manufacturing-instruction',
      count: 1,
      names: [miCode],
    });
    expect(refusal.dependents[1]).toEqual({
      kind: 'daily-bom',
      count: 1,
      names: [orderNumber],
    });
    expect(await materials.find(material.id)).not.toBeNull();

    // Free again once every reference is gone — and deleting it deletes
    // nothing else.
    await prisma.bom.delete({ where: { id: bomId } });
    await removeMiRows(prisma, [mi.id]);
    await prisma.product.delete({ where: { id: productId } });
    await execute(new DeleteMaterialCommand(material.id));

    expect(await materials.find(material.id)).toBeNull();
    expect(await components.find(component.id)).not.toBeNull();
  });

  it('refuses renaming a component an MI and a daily BOM use', async () => {
    const material = await registeredMaterial();
    const component = await registeredComponent();
    const mi = await miOf(
      await productNamed(),
      component.id.asString(),
      material.id.asString(),
    );
    await dailyBomOf(mi, await standardBomOf(mi));

    const refusal = await refusalOf(
      execute(
        new EditComponentCommand(
          component.id,
          ComponentName.fromString(`نام دیگر ${randomUUID()}`),
        ),
      ),
    );

    expect(
      refusal.dependents.map(({ kind, count }) => `${kind}:${count}`),
    ).toEqual(['manufacturing-instruction:1', 'daily-bom:1']);
    const kept = await components.get(component.id);
    expect(kept.name().asString()).toBe(component.name().asString());
  });

  it("refuses deleting a product an MI is of, keeping the product's row", async () => {
    const material = await registeredMaterial();
    const component = await registeredComponent();
    const productId = await productNamed();
    const miCode = `MI-${randomUUID()}`;
    await miOf(
      productId,
      component.id.asString(),
      material.id.asString(),
      miCode,
    );

    const refusal = await refusalOf(
      execute(new DeleteProductCommand(Identity.fromString(productId))),
    );

    expect(refusal.dependents).toEqual([
      { kind: 'manufacturing-instruction', count: 1, names: [miCode] },
    ]);
    expect(
      await prisma.product.findUnique({ where: { id: productId } }),
    ).not.toBeNull();
  });

  it('refuses switching off a standard BOM a daily BOM is pinned to', async () => {
    const material = await registeredMaterial();
    const component = await registeredComponent();
    const mi = await miOf(
      await productNamed(),
      component.id.asString(),
      material.id.asString(),
    );
    const standardBomId = await standardBomOf(mi);
    const orderNumber = `ORD-${randomUUID()}`;
    await dailyBomOf(mi, standardBomId, orderNumber);

    const refusal = await refusalOf(
      execute(
        new EditStandardBomCommand(
          Identity.fromString(standardBomId),
          Role.Management,
          undefined,
          false,
        ),
      ),
    );

    expect(refusal.dependents).toEqual([
      { kind: 'daily-bom', count: 1, names: [orderNumber] },
    ]);
    const stored = await prisma.standardBom.findUniqueOrThrow({
      where: { id: standardBomId },
    });
    expect(stored.active).toBe(true);
  });

  it('persists the re-sample link, and refuses deleting a re-sampled daily BOM until its re-sample is gone', async () => {
    const orderNumber = `ORD-${randomUUID()}`;
    const source = dailyBom(orderNumber);
    source.reject('مصطفی', 'وزن مس خارج از محدوده است');
    await savedBom(source);
    const resample = await savedBom(
      source.resample(
        true,
        {
          mi: DAILY_BOM_MI,
          currentStandardBomId: source.standardBomId(),
        },
        SampleLength.ofCentimetres(100),
        source.components(),
        undefined,
        'یاشار',
      ),
    );

    const stored = await prisma.bom.findUniqueOrThrow({
      where: { id: resample.id.asString() },
    });
    expect(stored.resampledFromId).toBe(source.id.asString());
    const loaded = await boms.get(resample.id);
    expect(loaded.resampledFromId()).toEqual(source.id);

    const refusal = await refusalOf(execute(new DeleteBomCommand(source.id)));
    expect(refusal.dependents).toEqual([
      { kind: 'resampled-daily-bom', count: 1, names: [orderNumber] },
    ]);
    expect(await boms.find(source.id)).not.toBeNull();

    await execute(new DeleteBomCommand(resample.id));
    await execute(new DeleteBomCommand(source.id));
    expect(await boms.find(source.id)).toBeNull();
  });

  it('refuses renaming equipment, and editing an activity — its specialty alone too — whose only plan item is deactivated', async () => {
    const equipmentId = await registeredEquipment();
    const activityId = await registeredActivity();
    const itemId = await planItemOf(equipmentId, activityId);
    await execute(
      new DeactivatePmPlanItemCommand(
        Identity.fromString(equipmentId),
        Identity.fromString(itemId),
      ),
    );
    const { name: equipmentName } = await prisma.equipment.findUniqueOrThrow({
      where: { id: equipmentId },
    });

    const equipmentRefusal = await refusalOf(
      execute(
        new RenameEquipmentCommand(
          Identity.fromString(equipmentId),
          EquipmentName.fromString(`نام دیگر ${randomUUID()}`),
        ),
      ),
    );
    const activityRefusal = await refusalOf(
      execute(
        new EditMaintenanceActivityCommand(
          Identity.fromString(activityId),
          MaintenanceActivityName.fromString(`نام دیگر ${randomUUID()}`),
          ActivitySpecialty.mechanical(),
        ),
      ),
    );
    const { name: activityName } =
      await prisma.maintenanceActivity.findUniqueOrThrow({
        where: { id: activityId },
      });
    const specialtyRefusal = await refusalOf(
      execute(
        new EditMaintenanceActivityCommand(
          Identity.fromString(activityId),
          MaintenanceActivityName.fromString(activityName),
          ActivitySpecialty.electrical(),
        ),
      ),
    );

    const pmPlanOfThisEquipment = [
      { kind: 'equipment-pm-plan', count: 1, names: [equipmentName] },
    ];
    expect(equipmentRefusal.dependents).toEqual(pmPlanOfThisEquipment);
    expect(activityRefusal.dependents).toEqual(pmPlanOfThisEquipment);
    expect(specialtyRefusal.dependents).toEqual(pmPlanOfThisEquipment);
  });

  it("keeps every name a user's history records after the user is re-roled and deleted", async () => {
    const adminId = await user(Role.SystemAdmin);
    const historyUserId = await user(Role.Management);
    const name = await displayNames.getName(Identity.fromString(historyUserId));

    // A daily BOM they registered, corrected and reviewed …
    const bom = dailyBom(`ORD-${randomUUID()}`, name);
    bom.edit(
      bom.orderNumber(),
      bom.trackingNumber(),
      'اصلاح شد',
      undefined,
      BomEditContext.of(
        name,
        BomEditor.withRole(Role.Management),
        BomEditSource.DailyBoms,
        'خطای ثبت',
        new Date('2026-01-01T00:00:00.000Z'),
      ),
    );
    bom.reject(name, 'وزن مس خارج از محدوده است');
    await savedBom(bom);
    // … and a PM job they performed.
    const equipmentId = await registeredEquipment();
    const itemId = await planItemOf(equipmentId, await registeredActivity());
    await execute(
      new RecordMaintenanceExecutionCommand(
        Identity.fromString(equipmentId),
        Identity.fromString(itemId),
        Identity.fromString(historyUserId),
        undefined,
        null,
      ),
    );

    await execute(
      new UpdateUserCommand(
        Identity.fromString(historyUserId),
        Identity.fromString(adminId),
        undefined,
        undefined,
        undefined,
        Role.QcInspector,
      ),
    );
    await execute(new DeleteUserCommand(Identity.fromString(historyUserId)));

    const detail = await bomReports.findDetailById(bom.id);
    expect(detail).not.toBeNull();
    expect(detail?.registeredBy).toBe(name);
    expect(detail?.reviewedBy).toBe(name);
    expect(detail?.editHistory.map((record) => record.editedBy())).toEqual([
      name,
    ]);
    const [execution] = await executions.forEquipment(
      Identity.fromString(equipmentId),
    );
    expect(execution.performedByName()).toBe(name);
  });
});
