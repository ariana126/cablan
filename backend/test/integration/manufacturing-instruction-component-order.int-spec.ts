import { randomUUID } from 'node:crypto';

import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { BomsModule } from '@boms/infrastructure/boms.module';
import { RecordHasDependents } from '@framework/application';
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
import { EditMiComponentInput } from '@manufacturing-instructions/application/commands/manufacturing-instruction-component.input';
import { GetManufacturingInstructionQuery } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction/get-manufacturing-instruction.query';
import { ManufacturingInstructionReadModel } from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import { ManufacturingInstructionsModule } from '@manufacturing-instructions/infrastructure/manufacturing-instructions.module';
import { ConfigModule } from '@nestjs/config';
import { CommandBus, CqrsModule, QueryBus } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ProductsModule } from '@products/infrastructure/products.module';
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';
import { Request, Response } from 'express';

import {
  madeBy,
  MiLine,
  MiRow,
  removeMiRows,
  seedMi,
  seedStandardBom,
} from './support/mi-rows';

// Issue #122 against Postgres as ADR 0011 leaves it, through the app's real
// module graph (no HTTP): an MI's component order stored as `position`, and
// a reordering of an MI in use — allowed to Management — carried by each
// module's `CompositionOrderPropagator` into its standard and daily BOMs in
// the edit's one transaction, nothing else of those rows touched, with one
// audit entry on the MI. Every case uses fresh ids and names and deletes its
// own rows; nothing truncates.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';
const NOT_ASKED = ApplyToRelatedRecords.notAsked();

function reordering(mi: MiRow, lines: EditMiComponentInput[]) {
  return new EditManufacturingInstructionCommand(
    Identity.fromString(mi.id),
    NOT_ASKED,
    undefined,
    undefined,
    undefined,
    lines,
  );
}

describe("an MI's component order", () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let queryBus: QueryBus;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;

  let actorId: string;
  let miIds: string[] = [];
  let bomIds: string[] = [];
  let componentIds: string[] = [];
  let materialIds: string[] = [];

  // Runs `work` the way a request does: through the real
  // ActorContextMiddleware, carrying a bearer token whose `sub` is the actor.
  function asManagement<T>(work: () => Promise<T>): Promise<T> {
    const request = {
      headers: { authorization: `Bearer ${jwt.sign({ sub: actorId })}` },
    } as unknown as Request;
    return new Promise<T>((resolve, reject) => {
      actorMiddleware.use(request, {} as Response, () => {
        work().then(resolve, reject);
      });
    });
  }

  let conductor: MiLine;
  let insulation: MiLine;
  let sheath: MiLine;
  let filler: MiLine;

  // The catalog entries the lines name, registered so the edit's catalog
  // lookup finds every one of them.
  async function catalogLine(
    name: string,
    materials: readonly string[],
  ): Promise<MiLine> {
    const component = await prisma.component.create({
      data: { name: `${name} ${randomUUID()}` },
    });
    componentIds.push(component.id);
    const lines: { materialId: string; name: string }[] = [];
    for (const material of materials) {
      const created = await prisma.material.create({
        data: {
          name: `${material} ${randomUUID()}`,
          code: `RM-${randomUUID()}`,
        },
      });
      materialIds.push(created.id);
      lines.push({ materialId: created.id, name: material });
    }
    return { componentId: component.id, name, materials: lines };
  }

  /**
   * An MI «هادی، عایق، روکش» (هادی with two materials), a standard BOM of it,
   * and an approved daily BOM of it that also holds «پرکننده», no longer on
   * the MI, between its lines — written straight into each owning module's
   * tables.
   */
  async function cableInUse() {
    const mi = await seedMi(prisma, {
      components: [conductor, insulation, sheath],
    });
    miIds.push(mi.id);
    const standardBom = await seedStandardBom(prisma, mi, { grams: 10 });
    const standardBomRow = await prisma.standardBom.findUniqueOrThrow({
      where: { id: standardBom.id },
    });
    const bom = await prisma.bom.create({
      data: {
        ...madeBy(mi, standardBom.id),
        orderNumber: `ORD-${randomUUID()}`,
        trackingNumber: `TRK-${randomUUID()}`,
        registeredBy: 'نیکروش',
        approvalStatus: 'approved',
        reviewedBy: 'رضایی',
        managementNote: 'تایید شد',
        components: {
          create: [conductor, filler, insulation, sheath].map(
            (line, position) => ({
              componentId: line.componentId,
              name: line.name,
              position,
              materials: {
                create: line.materials.map((material, materialPosition) => ({
                  ...material,
                  weight: 11 + materialPosition,
                  position: materialPosition,
                })),
              },
            }),
          ),
        },
      },
    });
    bomIds.push(bom.id);
    return { mi, standardBom: standardBomRow, bom };
  }

  /** What a client resends for a line it keeps: the ids it was given. */
  function resent(line: MiLine): EditMiComponentInput {
    return {
      componentId: line.componentId,
      materials: line.materials.map(({ materialId }) => ({ materialId })),
    };
  }

  function read(mi: MiRow) {
    return queryBus.execute<
      GetManufacturingInstructionQuery,
      ManufacturingInstructionReadModel
    >(new GetManufacturingInstructionQuery(Identity.fromString(mi.id)));
  }

  async function standardBomOrder(standardBomId: string) {
    const lines = await prisma.standardBomComponent.findMany({
      where: { standardBomId },
      orderBy: { position: 'asc' },
    });
    return lines.map(({ name, position }) => `${position}:${name}`);
  }

  async function dailyBomOrder(bomId: string) {
    const lines = await prisma.bomComponent.findMany({
      where: { bomId },
      orderBy: { position: 'asc' },
      include: { materials: { orderBy: { position: 'asc' } } },
    });
    return lines.map(({ name, position, materials }) => {
      const weights = materials.map(
        (material) => material.name + '=' + String(material.weight),
      );
      return `${position}:${name}(${weights.join(',')})`;
    });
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

    actorId = randomUUID();
    await prisma.user.create({
      data: {
        id: actorId,
        name: `مصطفی ${actorId}`,
        username: `integration-${actorId}`,
        passwordHash: UNUSABLE_HASH,
        role: Role.Management,
      },
    });
  });

  beforeEach(async () => {
    conductor = await catalogLine('هادی', ['مس', 'روی']);
    insulation = await catalogLine('عایق', ['PVC']);
    sheath = await catalogLine('روکش', ['PE']);
    filler = await catalogLine('پرکننده', ['PVC']);
  });

  afterEach(async () => {
    await prisma.auditLogEntry.deleteMany({
      where: { recordId: { in: miIds } },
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

  it('is read back as stored, each component with its materials in their order', async () => {
    const { mi } = await cableInUse();

    const stored = await read(mi);

    expect(
      stored.components.map(
        ({ name, materials }) =>
          `${name}(${materials.map((material) => material.name).join(',')})`,
      ),
    ).toEqual(['هادی(مس,روی)', 'عایق(PVC)', 'روکش(PE)']);
  });

  it('is changed on an MI in use, and every standard and daily BOM of it follows, nothing else of them moving', async () => {
    const { mi, standardBom, bom } = await cableInUse();
    const dailyBomBefore = await dailyBomOrder(bom.id);

    await asManagement(() =>
      commandBus.execute(
        reordering(mi, [resent(sheath), resent(conductor), resent(insulation)]),
      ),
    );

    const stored = await read(mi);
    expect(stored.components.map(({ name }) => name)).toEqual([
      'روکش',
      'هادی',
      'عایق',
    ]);
    expect(stored.components[1].materials.map(({ name }) => name)).toEqual([
      'مس',
      'روی',
    ]);
    expect(await standardBomOrder(standardBom.id)).toEqual([
      '0:روکش',
      '1:هادی',
      '2:عایق',
    ]);
    // «پرکننده» is no longer on the MI: it keeps its place after the
    // matched lines.
    expect(await dailyBomOrder(bom.id)).toEqual([
      '0:روکش(PE=11)',
      '1:هادی(مس=11,روی=12)',
      '2:عایق(PVC=11)',
      '3:پرکننده(PVC=11)',
    ]);
    expect(dailyBomBefore).toHaveLength(4);
    const [standardBomAfter, bomAfter] = await Promise.all([
      prisma.standardBom.findUniqueOrThrow({ where: { id: standardBom.id } }),
      prisma.bom.findUniqueOrThrow({ where: { id: bom.id } }),
    ]);
    expect(standardBomAfter.updatedAt).toEqual(standardBom.updatedAt);
    expect(bomAfter.updatedAt).toEqual(bom.updatedAt);
    expect(bomAfter.approvalStatus).toBe('approved');
    expect(bomAfter.editHistory).toEqual([]);
  });

  it('is recorded as one edit of the MI, its order before and after', async () => {
    const { mi, standardBom, bom } = await cableInUse();

    await asManagement(() =>
      commandBus.execute(
        reordering(mi, [resent(insulation), resent(sheath), resent(conductor)]),
      ),
    );

    const entries = await prisma.auditLogEntry.findMany({
      where: { recordId: { in: [mi.id, standardBom.id, bom.id] } },
      include: { changes: true },
    });
    expect(
      entries.map(({ recordType, action, changes }) => ({
        recordType,
        action,
        changes: changes.map(({ field, previousValue, newValue }) => ({
          field,
          previousValue,
          newValue,
        })),
      })),
    ).toEqual([
      {
        recordType: 'ManufacturingInstruction',
        action: 'Edited',
        changes: [
          {
            field: 'componentOrder',
            previousValue: 'هادی، عایق، روکش',
            newValue: 'عایق، روکش، هادی',
          },
        ],
      },
    ]);
  });

  it('is left as it was when the same edit also adds a component to an MI in use', async () => {
    const { mi, standardBom } = await cableInUse();
    const armour = await catalogLine('زره', ['فولاد']);

    await expect(
      asManagement(() =>
        commandBus.execute(
          reordering(mi, [
            resent(sheath),
            resent(conductor),
            resent(insulation),
            resent(armour),
          ]),
        ),
      ),
    ).rejects.toBeInstanceOf(RecordHasDependents);

    const kept = await read(mi);
    expect(kept.components.map(({ name }) => name)).toEqual([
      'هادی',
      'عایق',
      'روکش',
    ]);
    expect(await standardBomOrder(standardBom.id)).toEqual([
      '0:هادی',
      '1:عایق',
      '2:روکش',
    ]);
  });
});
