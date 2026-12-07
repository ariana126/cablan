import { Bom } from '@boms/domain/bom.aggregate';
import { BomRepository } from '@boms/domain/service/bom.repository';
import { OrderNumber } from '@boms/domain/value/order-number.vo';
import { DomainEventDispatcher } from '@framework/application';
import { Clock, Identity } from '@framework/domain';
import {
  ModelDelegate,
  PrismaEntityRepository,
  PrismaService,
} from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Prisma } from '@prisma/client';

import { BomComponentRecord, BomMapper, BomRecord } from './bom.mapper';
import { idsWithLaterRegistration } from './later-registration';

// The full row shape `bom.findUnique`/`upsert`/`delete` return once
// `components`/`materials` are included — used only inside this file to
// reshape a Prisma result into the flat `BomRecord` the domain mapper
// expects.
type BomWithComposition = Prisma.BomGetPayload<{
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

function toRecord(record: BomWithComposition): BomRecord {
  return {
    id: record.id,
    manufacturingInstructionId: record.manufacturingInstructionId,
    standardBomId: record.standardBomId,
    miCode: record.miCode,
    productName: record.productName,
    productCode: record.productCode,
    standardLength: record.standardLength,
    sampleLength: record.sampleLength,
    orderNumber: record.orderNumber,
    trackingNumber: record.trackingNumber,
    description: record.description,
    registeredBy: record.registeredBy,
    approvalStatus: record.approvalStatus,
    reviewedBy: record.reviewedBy,
    managementNote: record.managementNote,
    pendingReviewChanges: record.pendingReviewChanges,
    editHistory: record.editHistory,
    resampledFromId: record.resampledFromId,
    updatedAt: record.updatedAt,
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

function toNestedCreate(components: BomComponentRecord[]) {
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
// path that doesn't set it explicitly, but a daily BOM's registration must
// not rely on it: Postgres' own `now()` is wall-clock time, which bypasses
// the injected `Clock` port entirely (a `TunableClock` under `NODE_ENV=test`)
// and produces a `registeredAt` the reporting queries' `registeredAtFrom`/
// `registeredAtTo` filters can never match against a test-frozen instant. So
// `createdAt` is stamped here, from the clock, on every `create` — never on
// `update`, since a daily BOM's registration instant is immutable. Pulled out
// as a pure function (mirroring `toNestedCreate` above) so the stamping can
// be unit-tested without a real database.
export function toCreateInput(record: BomRecord, createdAt: Date) {
  return {
    id: record.id,
    manufacturingInstructionId: record.manufacturingInstructionId,
    standardBomId: record.standardBomId,
    miCode: record.miCode,
    productName: record.productName,
    productCode: record.productCode,
    standardLength: record.standardLength,
    sampleLength: record.sampleLength,
    orderNumber: record.orderNumber,
    trackingNumber: record.trackingNumber,
    description: record.description,
    registeredBy: record.registeredBy,
    approvalStatus: record.approvalStatus,
    reviewedBy: record.reviewedBy,
    managementNote: record.managementNote,
    pendingReviewChanges: asJsonColumn(record.pendingReviewChanges),
    editHistory: asJsonColumn(record.editHistory),
    // Set once, at registration: an update never rewrites it.
    resampledFromId: record.resampledFromId,
    createdAt,
    components: { create: toNestedCreate(record.components) },
  };
}

/**
 * A save of an existing daily BOM (ADR 0011's late pinning). Its pin is
 * never written unless an edit re-pointed it at another MI: a standard
 * BOM's registration may have pinned it since it was loaded
 * (`StandardBomPinPropagator`), and an ordinary save — an edit, an
 * approval — must not undo that. Nor need it write the pin it holds: only
 * a late pin or a re-point ever sets one, both in storage, so storage
 * always has the pin a loaded daily BOM holds. A re-point writes its pin,
 * or its absence, outright.
 */
export function toUpdateInput(record: Omit<BomRecord, 'id'>) {
  const data = {
    manufacturingInstructionId: record.manufacturingInstructionId,
    miCode: record.miCode,
    productName: record.productName,
    productCode: record.productCode,
    standardLength: record.standardLength,
    sampleLength: record.sampleLength,
    orderNumber: record.orderNumber,
    trackingNumber: record.trackingNumber,
    description: record.description,
    registeredBy: record.registeredBy,
    approvalStatus: record.approvalStatus,
    reviewedBy: record.reviewedBy,
    managementNote: record.managementNote,
    pendingReviewChanges: asJsonColumn(record.pendingReviewChanges),
    editHistory: asJsonColumn(record.editHistory),
    components: { create: toNestedCreate(record.components) },
  };
  return record.repointed === true
    ? { ...data, standardBomId: record.standardBomId }
    : data;
}

// `pendingReviewChanges` and `editHistory` are plain JSON-safe data
// (`BomMapper` writes them through their column writers), which Prisma's JSON
// input type cannot see through their `unknown`.
function asJsonColumn(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

/**
 * `ModelDelegate<BomRecord>` implemented by hand rather than returned as
 * `tx.bom` directly, unlike `PrismaComponentRepository`/
 * `PrismaMaterialRepository`: a daily BOM's aggregate spans three tables
 * (`bom`, `bom_component`, `bom_material`) — the same reason
 * `PrismaStandardBomRepository` needs one. This adapter loads/saves the
 * nested shape `BomMapper` expects. See src/modules/boms/CLAUDE.md.
 */
class BomDelegate implements ModelDelegate<BomRecord> {
  constructor(
    private readonly db: Prisma.TransactionClient,
    private readonly clock: Clock,
  ) {}

  async findUnique(args: { where: { id: string } }): Promise<BomRecord | null> {
    const record = await this.db.bom.findUnique({
      where: args.where,
      include: COMPOSITION_INCLUDE,
    });
    return record ? toRecord(record) : null;
  }

  async upsert(args: {
    where: { id: string };
    create: BomRecord;
    update: Omit<BomRecord, 'id'>;
  }): Promise<BomRecord> {
    const { where, create, update } = args;
    // `Bom.edit()` discards the previous composition in full rather than
    // merging with it — this mirrors that literally, deleting the daily
    // BOM's existing `bom_component` rows (cascading to `bom_material`)
    // before recreating the composition the aggregate now holds. Runs on
    // the transaction `PrismaEntityRepository.save()` opened, so both
    // statements commit or roll back together with the BOM's events'
    // subscribers (ADR 0007).
    await this.db.bomComponent.deleteMany({ where: { bomId: where.id } });
    const saved = await this.db.bom.upsert({
      where,
      create: toCreateInput(create, this.clock.now()),
      update: toUpdateInput(update),
      include: COMPOSITION_INCLUDE,
    });
    return toRecord(saved);
  }

  async delete(args: { where: { id: string } }): Promise<BomRecord> {
    // `onDelete: Cascade` on `bom_component`/`bom_material` removes the rest
    // of the composition; the master `Component`/`Material` rows (and the
    // standard BOM) those lines/ids point at are untouched — they are
    // standalone aggregates with their own lifecycle.
    const record = await this.db.bom.delete({
      where: args.where,
      include: COMPOSITION_INCLUDE,
    });
    return toRecord(record);
  }
}

@Injectable()
export class PrismaBomRepository
  extends PrismaEntityRepository<Bom, BomRecord>
  implements BomRepository
{
  constructor(
    txHost: TransactionHost<TransactionalAdapterPrisma<PrismaService>>,
    dispatcher: DomainEventDispatcher,
    private readonly clock: Clock,
  ) {
    super(txHost, dispatcher);
  }

  protected delegate(): ModelDelegate<BomRecord> {
    return new BomDelegate(this.txHost.tx, this.clock);
  }

  protected toDomain(record: BomRecord): Bom {
    return BomMapper.toDomain(record);
  }

  protected toPersistence(entity: Bom): BomRecord {
    return BomMapper.toPersistence(entity);
  }

  // `SELECT … FOR UPDATE` on the `bom` row, inside the transaction `save()`
  // then joins: a concurrent `modify()` of the same BOM blocks on the lock
  // until this one commits, and only then loads — read committed, so it sees
  // what this one wrote. An unknown id locks nothing and `get()` throws
  // `EntityNotFound`.
  async modify(id: Identity, change: (bom: Bom) => void): Promise<void> {
    await this.txHost.withTransaction(async () => {
      await this.txHost.tx
        .$queryRaw`SELECT 1 FROM bom WHERE id = ${id.asString()} FOR UPDATE`;
      const bom = await this.get(id);
      change(bom);
      await this.save(bom);
    });
  }

  // On `txHost.tx`, so inside a write it sees that transaction's own rows.
  async isLatestOfItsTrackingNumber(id: Identity): Promise<boolean> {
    const later = await idsWithLaterRegistration(this.txHost.tx, [
      id.asString(),
    ]);
    return !later.has(id.asString());
  }

  async list(): Promise<Bom[]> {
    const records = await this.txHost.tx.bom.findMany({
      include: COMPOSITION_INCLUDE,
    });
    return records.map((record) => this.toDomain(toRecord(record)));
  }

  async listByOrderNumber(orderNumber: OrderNumber): Promise<Bom[]> {
    const records = await this.txHost.tx.bom.findMany({
      where: { orderNumber: orderNumber.asString() },
      include: COMPOSITION_INCLUDE,
    });
    return records.map((record) => this.toDomain(toRecord(record)));
  }
}
