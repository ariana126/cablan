import { DomainEventDispatcher } from '@framework/application';
import { Clock, Identity } from '@framework/domain';
import {
  ModelDelegate,
  PrismaEntityRepository,
  PrismaService,
} from '@framework/infrastructure';
import { StandardBomRepository } from '@manufacturing-instructions/domain/service/standard-bom.repository';
import { StandardBom } from '@manufacturing-instructions/domain/standard-bom.aggregate';
import { StandardBomRegistrationEntry } from '@manufacturing-instructions/domain/value/standard-bom-registration-order';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Prisma } from '@prisma/client';

import {
  StandardBomComponentRecord,
  StandardBomMapper,
  StandardBomRecord,
} from './standard-bom.mapper';

// The full row shape `standardBom.findUnique`/`upsert`/`delete` return once
// `components`/`materials` are included — used only inside this file to
// reshape a Prisma result into the flat `StandardBomRecord` the domain
// mapper expects.
type StandardBomWithComposition = Prisma.StandardBomGetPayload<{
  include: { components: { include: { materials: true } } };
}>;

// Components and materials come back in the order the aggregate's arrays
// defined, recorded as `position` by `toNestedCreate` below — Prisma
// guarantees no order on an `include` without an `orderBy`.
const COMPOSITION_INCLUDE = {
  components: {
    orderBy: { position: 'asc' },
    include: { materials: { orderBy: { position: 'asc' } } },
  },
} as const;

function toRecord(record: StandardBomWithComposition): StandardBomRecord {
  return {
    id: record.id,
    manufacturingInstructionId: record.manufacturingInstructionId,
    active: record.active,
    description: record.description,
    components: record.components.map((component) => ({
      componentId: component.componentId,
      name: component.name,
      materials: component.materials.map((material) => ({
        materialId: material.materialId,
        name: material.name,
        weight: material.weight,
      })),
    })),
  };
}

function toNestedCreate(components: StandardBomComponentRecord[]) {
  return components.map((component, componentPosition) => ({
    componentId: component.componentId,
    name: component.name,
    position: componentPosition,
    materials: {
      create: component.materials.map((material, materialPosition) => ({
        materialId: material.materialId,
        name: material.name,
        weight: material.weight,
        position: materialPosition,
      })),
    },
  }));
}

// `created_at` carries `@default(now())` in the schema as a fallback for any
// path that doesn't set it explicitly, but a Standard BOM's registration must
// not rely on it: Postgres' own `now()` is wall-clock time, which bypasses
// the injected `Clock` port entirely (a `TunableClock` under `NODE_ENV=test`)
// — the same gap `boms/infrastructure/persistence/bom.repository.ts` had for
// `Bom.createdAt` (see its comment). So `createdAt` is stamped here, from the
// clock, on every `create` — never on `update`, since a Standard BOM's
// registration instant is immutable (its `registration_sequence`, the
// tie-break, is the column's own SERIAL). Pulled out as a pure function (mirroring
// `toNestedCreate` above) so the stamping can be unit-tested without a real
// database.
export function toCreateInput(record: StandardBomRecord, createdAt: Date) {
  return {
    id: record.id,
    manufacturingInstructionId: record.manufacturingInstructionId,
    active: record.active,
    description: record.description,
    createdAt,
    components: { create: toNestedCreate(record.components) },
  };
}

/**
 * `ModelDelegate<StandardBomRecord>` implemented by hand rather than returned
 * as `tx.standardBom` directly, unlike `PrismaComponentRepository`/
 * `PrismaMaterialRepository`: a standard BOM's aggregate spans three tables
 * (`standard_bom`, `standard_bom_component`, `standard_bom_material`) — the
 * same reason `PrismaManufacturingInstructionRepository` needs one. This adapter loads/saves
 * the nested shape `StandardBomMapper` expects. See
 * `src/modules/manufacturing-instructions/CLAUDE.md`.
 */
class StandardBomDelegate implements ModelDelegate<StandardBomRecord> {
  constructor(
    private readonly db: Prisma.TransactionClient,
    private readonly clock: Clock,
  ) {}

  async findUnique(args: {
    where: { id: string };
  }): Promise<StandardBomRecord | null> {
    const record = await this.db.standardBom.findUnique({
      where: args.where,
      include: COMPOSITION_INCLUDE,
    });
    return record ? toRecord(record) : null;
  }

  async upsert(args: {
    where: { id: string };
    create: StandardBomRecord;
    update: Omit<StandardBomRecord, 'id'>;
  }): Promise<StandardBomRecord> {
    const { where, create, update } = args;
    // `StandardBom.edit()` discards the previous composition
    // in full rather than merging with it — this mirrors that literally,
    // deleting the existing `standard_bom_component` rows (cascading to
    // `standard_bom_material`) before recreating the composition the
    // aggregate now holds. Runs on the transaction
    // `PrismaEntityRepository.save()` opened (ADR 0007).
    await this.db.standardBomComponent.deleteMany({
      where: { standardBomId: where.id },
    });
    const saved = await this.db.standardBom.upsert({
      where,
      create: toCreateInput(create, this.clock.now()),
      update: {
        active: update.active,
        description: update.description,
        components: { create: toNestedCreate(update.components) },
      },
      include: COMPOSITION_INCLUDE,
    });
    return toRecord(saved);
  }

  async delete(args: { where: { id: string } }): Promise<StandardBomRecord> {
    // `onDelete: Cascade` on `standard_bom_component`/`standard_bom_material`
    // removes the rest of the composition; the master `Component`/`Material`
    // rows those lines point at, and its MI, are untouched.
    const record = await this.db.standardBom.delete({
      where: args.where,
      include: COMPOSITION_INCLUDE,
    });
    return toRecord(record);
  }
}

@Injectable()
export class PrismaStandardBomRepository
  extends PrismaEntityRepository<StandardBom, StandardBomRecord>
  implements StandardBomRepository
{
  constructor(
    txHost: TransactionHost<TransactionalAdapterPrisma<PrismaService>>,
    dispatcher: DomainEventDispatcher,
    private readonly clock: Clock,
  ) {
    super(txHost, dispatcher);
  }

  protected delegate(): ModelDelegate<StandardBomRecord> {
    return new StandardBomDelegate(this.txHost.tx, this.clock);
  }

  protected toDomain(record: StandardBomRecord): StandardBom {
    return StandardBomMapper.toDomain(record);
  }

  protected toPersistence(entity: StandardBom): StandardBomRecord {
    return StandardBomMapper.toPersistence(entity);
  }

  async registrationsOf(
    manufacturingInstructionId: Identity,
  ): Promise<StandardBomRegistrationEntry[]> {
    const rows = await this.txHost.tx.standardBom.findMany({
      where: {
        manufacturingInstructionId: manufacturingInstructionId.asString(),
      },
      select: { id: true, createdAt: true, registrationSequence: true },
    });
    return rows.map((row) => ({
      standardBomId: row.id,
      registeredAt: row.createdAt,
      sequence: row.registrationSequence,
    }));
  }
}
