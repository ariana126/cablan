import { randomUUID } from 'node:crypto';

import { AuditLogRepository } from '@audit-logging/application/service/audit-log.repository';
import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import {
  DomainEventHandler,
  DomainEventHandlerOf,
} from '@framework/application';
import { EntityNotFound, Identity, Role } from '@framework/domain';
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
import { ManufacturingInstructionEdited } from '@manufacturing-instructions/domain/events/manufacturing-instruction-edited.event';
import { ManufacturingInstruction } from '@manufacturing-instructions/domain/manufacturing-instruction.aggregate';
import { ManufacturingInstructionRepository } from '@manufacturing-instructions/domain/service/manufacturing-instruction.repository';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { MiComponentLine } from '@manufacturing-instructions/domain/value/mi-component-line.vo';
import { MiMaterialLine } from '@manufacturing-instructions/domain/value/mi-material-line.vo';
import { MiProduct } from '@manufacturing-instructions/domain/value/mi-product.vo';
import {
  RevisedComponentLine,
  RevisedMaterialLine,
} from '@manufacturing-instructions/domain/value/revised-component-line.vo';
import { StandardLength } from '@manufacturing-instructions/domain/value/standard-length.vo';
import { ManufacturingInstructionsModule } from '@manufacturing-instructions/infrastructure/manufacturing-instructions.module';
import { Injectable, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CqrsModule } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { MaterialDeleted } from '@products/domain/events/material-deleted.event';
import { MaterialRegistered } from '@products/domain/events/material-registered.event';
import { Material } from '@products/domain/material.aggregate';
import { MaterialRepository } from '@products/domain/service/material.repository';
import { MaterialCode } from '@products/domain/value/material-code.vo';
import { MaterialName } from '@products/domain/value/material-name.vo';
import { ProductsModule } from '@products/infrastructure/products.module';
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';
import { Request, Response } from 'express';

// ADR 0007: an aggregate's change and its audit entry commit or roll back
// together. Runs against the test stack's real Postgres (see
// `make run-integration-tests`). Every case uses fresh ids and unique
// names and deletes its own rows; nothing truncates.

const TRIPWIRE_FAILURE = 'tripwire: a subscriber failed';
// Stored in app_user.password_hash for the test actors; never used to log in.
const UNUSABLE_HASH = 'not-a-bcrypt-hash';

/** A switch the extra subscribers below consult: they fail only when armed. */
@Injectable()
class Tripwire {
  private armed = false;

  arm(): void {
    this.armed = true;
  }

  disarm(): void {
    this.armed = false;
  }

  check(): Promise<void> {
    return this.armed
      ? Promise.reject(new Error(TRIPWIRE_FAILURE))
      : Promise.resolve();
  }
}

@DomainEventHandler(MaterialRegistered)
class MaterialRegisteredTripwire implements DomainEventHandlerOf<MaterialRegistered> {
  constructor(private readonly tripwire: Tripwire) {}

  handle(): Promise<void> {
    return this.tripwire.check();
  }
}

@DomainEventHandler(MaterialDeleted)
class MaterialDeletedTripwire implements DomainEventHandlerOf<MaterialDeleted> {
  constructor(private readonly tripwire: Tripwire) {}

  handle(): Promise<void> {
    return this.tripwire.check();
  }
}

@DomainEventHandler(ManufacturingInstructionEdited)
class MiEditedTripwire implements DomainEventHandlerOf<ManufacturingInstructionEdited> {
  constructor(private readonly tripwire: Tripwire) {}

  handle(): Promise<void> {
    return this.tripwire.check();
  }
}

// The dispatcher runs an event's handlers in discovery order, which is the
// order Nest's scanner inserted their modules: the root module first, then
// its imports depth-first. Provided on the root module, these tripwires
// would fire before the audit handlers and fail before `record()` was ever
// reached, so "no audit entry" would hold however `record()` wrote. Imported
// after AuditLoggingModule instead, they fire once the entry has been written
// inside the transaction, and the rollback cases prove it was undone.
@Module({
  providers: [
    Tripwire,
    MaterialRegisteredTripwire,
    MaterialDeletedTripwire,
    MiEditedTripwire,
  ],
  exports: [Tripwire],
})
class TripwireModule {}

// A composition holds its lines in nested rows since ADR 0011 an MI's, not
// a product's: one component of one material, under fresh ids.
function compositionLine(
  componentName: string,
  materialName: string,
): MiComponentLine {
  return MiComponentLine.of(Identity.new(), componentName, [
    MiMaterialLine.of(Identity.new(), materialName),
  ]);
}

const MI_PRODUCT = MiProduct.of(Identity.new(), 'Integration product', null);

// An MI no other record uses re-made with `lines` in place of all its own.
function recomposed(
  mi: ManufacturingInstruction,
  lines: MiComponentLine[],
): void {
  const revision = mi.classifyRevision(
    {
      miCode: mi.miCode(),
      standardLength: mi.standardLength(),
      productId: MI_PRODUCT.productId(),
      components: lines.map((line) =>
        RevisedComponentLine.added(
          line.componentId(),
          line.name(),
          line
            .materials()
            .map((material) => RevisedMaterialLine.added(material)),
        ),
      ),
    },
    false,
  );
  mi.revise(revision, MI_PRODUCT);
}

interface Actor {
  readonly id: string;
  readonly name: string;
}

describe('transactional audit trail', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let materials: MaterialRepository;
  let mis: ManufacturingInstructionRepository;
  let auditLog: AuditLogRepository;
  let tripwire: Tripwire;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;
  // Assigned in beforeAll, before any case runs.
  let actor: Actor;
  let otherActor: Actor;
  let createdMaterialIds: string[] = [];
  let createdMiIds: string[] = [];

  // Runs `work` the way a request does: through the real
  // ActorContextMiddleware, carrying a bearer token whose `sub` is `userId`.
  // Everything `work` awaits inherits that actor.
  function runAs<T>(userId: string, work: () => Promise<T>): Promise<T> {
    const request = {
      headers: { authorization: `Bearer ${jwt.sign({ sub: userId })}` },
    } as unknown as Request;
    return new Promise<T>((resolve, reject) => {
      actorMiddleware.use(request, {} as Response, () => {
        work().then(resolve, reject);
      });
    });
  }

  async function createActor(): Promise<Actor> {
    const id = randomUUID();
    const name = `Integration actor ${id}`;
    await prisma.user.create({
      data: {
        id,
        name,
        username: `integration-${id}`,
        passwordHash: UNUSABLE_HASH,
        role: Role.SystemAdmin,
      },
    });
    return { id, name };
  }

  function newMaterial(): Material {
    const material = Material.register(
      MaterialName.fromString(`Integration material ${randomUUID()}`),
      MaterialCode.fromString(`INT-${randomUUID()}`),
    );
    createdMaterialIds.push(material.id.asString());
    return material;
  }

  async function savedMi(): Promise<ManufacturingInstruction> {
    const mi = ManufacturingInstruction.register({
      miCode: MiCode.fromString(`MI-${randomUUID()}`),
      standardLength: StandardLength.of(305),
      product: MI_PRODUCT,
      components: [compositionLine('Core', 'Copper')],
    });
    createdMiIds.push(mi.id.asString());
    await mis.save(mi);
    return mi;
  }

  function materialRow(material: Material) {
    return prisma.material.findUnique({
      where: { id: material.id.asString() },
    });
  }

  function auditEntriesFor(recordId: string) {
    return prisma.auditLogEntry.findMany({ where: { recordId } });
  }

  async function compositionOf(manufacturingInstructionId: string) {
    const rows = await prisma.manufacturingInstructionComponent.findMany({
      where: { manufacturingInstructionId },
      include: { materials: { orderBy: { name: 'asc' } } },
      orderBy: { name: 'asc' },
    });
    return rows.map((row) => ({
      name: row.name,
      materials: row.materials.map((material) => material.name),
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
        ShiftSchedulingModule,
        AuditLoggingModule,
        // Must stay after AuditLoggingModule; see TripwireModule.
        TripwireModule,
      ],
    }).compile();
    await moduleRef.init();

    prisma = moduleRef.get(PrismaService, { strict: false });
    materials = moduleRef.get(MaterialRepository, { strict: false });
    mis = moduleRef.get(ManufacturingInstructionRepository, {
      strict: false,
    });
    auditLog = moduleRef.get(AuditLogRepository, { strict: false });
    tripwire = moduleRef.get(Tripwire, { strict: false });
    jwt = moduleRef.get(JwtService, { strict: false });
    actorMiddleware = moduleRef.get(ActorContextMiddleware, { strict: false });

    actor = await createActor();
    otherActor = await createActor();
  });

  afterEach(async () => {
    tripwire.disarm();
    jest.restoreAllMocks();
    await prisma.auditLogEntry.deleteMany({
      where: {
        recordId: { in: [...createdMaterialIds, ...createdMiIds] },
      },
    });
    await prisma.material.deleteMany({
      where: { id: { in: createdMaterialIds } },
    });
    await prisma.manufacturingInstruction.deleteMany({
      where: { id: { in: createdMiIds } },
    });
    createdMaterialIds = [];
    createdMiIds = [];
  });

  afterAll(async () => {
    const actorIds = [actor, otherActor].flatMap((created) =>
      created ? [created.id] : [],
    );
    await prisma?.user.deleteMany({ where: { id: { in: actorIds } } });
    await moduleRef?.close();
  });

  // Case 1 (spec): commit.
  it('commits the change and exactly one audit entry for it, stamped with the actor', async () => {
    const material = newMaterial();

    await runAs(actor.id, () => materials.save(material));

    expect(await materialRow(material)).not.toBeNull();
    expect(await auditEntriesFor(material.id.asString())).toEqual([
      expect.objectContaining({
        recordType: 'Material',
        action: 'Registered',
        actorId: actor.id,
        actorName: actor.name,
      }),
    ]);
  });

  // Case 2 (spec): save rolls back.
  it('rolls back a new row and its audit entry when a subscriber fails during save', async () => {
    const material = newMaterial();
    tripwire.arm();

    await expect(
      runAs(actor.id, () => materials.save(material)),
    ).rejects.toThrow(TRIPWIRE_FAILURE);

    expect(await materialRow(material)).toBeNull();
    expect(await auditEntriesFor(material.id.asString())).toEqual([]);
  });

  // Case 3 (spec): delete rolls back.
  it('keeps the row when a subscriber fails during delete', async () => {
    const material = newMaterial();
    await materials.save(material);
    const stored = await materials.get(material.id);
    stored.delete();
    tripwire.arm();

    await expect(
      runAs(actor.id, () => materials.delete(stored)),
    ).rejects.toThrow(TRIPWIRE_FAILURE);

    expect(await materialRow(material)).not.toBeNull();
    expect(await auditEntriesFor(material.id.asString())).toEqual([]);
  });

  // Case 4 (spec): nested write rolls back.
  it('keeps the original composition rows when a subscriber fails while replacing them', async () => {
    const mi = await savedMi();
    const stored = await mis.get(mi.id);
    recomposed(stored, [compositionLine('Sheath', 'PVC')]);
    tripwire.arm();

    await expect(runAs(actor.id, () => mis.save(stored))).rejects.toThrow(
      TRIPWIRE_FAILURE,
    );

    expect(await compositionOf(mi.id.asString())).toEqual([
      { name: 'Core', materials: ['Copper'] },
    ]);
  });

  // Case 5 (spec): no actor. Runs outside any request and any CLS context,
  // which is exactly how DefaultAdminSeeder saves at boot.
  it('commits a change made with no actor, and writes no audit entry for it', async () => {
    const material = newMaterial();

    await materials.save(material);

    expect(await materialRow(material)).not.toBeNull();
    expect(await auditEntriesFor(material.id.asString())).toEqual([]);
  });

  // Case 6 (Review Focus 1; ADR 0007's Compliance fitness function).
  it('rolls back the change when its audit entry cannot be written', async () => {
    const material = newMaterial();
    jest
      .spyOn(auditLog, 'record')
      .mockRejectedValueOnce(new Error('audit store unavailable'));

    await expect(
      runAs(actor.id, () => materials.save(material)),
    ).rejects.toThrow('audit store unavailable');

    expect(await materialRow(material)).toBeNull();
  });

  // Case 7 (Review Focus 2): the actor's user row does not exist at all.
  // (Users are soft-deleted, and a soft-deleted actor still resolves.)
  it('rolls back the change when the actor no longer exists', async () => {
    const material = newMaterial();

    await expect(
      runAs(randomUUID(), () => materials.save(material)),
    ).rejects.toBeInstanceOf(EntityNotFound);

    expect(await materialRow(material)).toBeNull();
    expect(await auditEntriesFor(material.id.asString())).toEqual([]);
  });

  // Case 8 (Review Focus 4): concurrent requests stay apart.
  it('keeps concurrent saves in separate transactions, each with its own actor', async () => {
    const first = newMaterial();
    const second = newMaterial();

    await Promise.all([
      runAs(actor.id, () => materials.save(first)),
      runAs(otherActor.id, () => materials.save(second)),
    ]);

    expect(await auditEntriesFor(first.id.asString())).toEqual([
      expect.objectContaining({ actorId: actor.id }),
    ]);
    expect(await auditEntriesFor(second.id.asString())).toEqual([
      expect.objectContaining({ actorId: otherActor.id }),
    ]);
  });

  // Case 9 (Review Focus 3): the delegates' delete-and-recreate, now on the
  // repository's transaction, still replaces the composition in full.
  it('replaces the composition rows in full when an edit commits', async () => {
    const mi = await savedMi();
    const stored = await mis.get(mi.id);
    recomposed(stored, [
      compositionLine('Sheath', 'PVC'),
      compositionLine('Jacket', 'Rubber'),
    ]);

    await runAs(actor.id, () => mis.save(stored));

    expect(await compositionOf(mi.id.asString())).toEqual([
      { name: 'Jacket', materials: ['Rubber'] },
      { name: 'Sheath', materials: ['PVC'] },
    ]);
  });
});
