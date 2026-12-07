import { DomainEventDispatcher } from '@framework/application';
import { Clock, EntityNotFound, Identity } from '@framework/domain';
import {
  ModelDelegate,
  PrismaEntityRepository,
  PrismaService,
} from '@framework/infrastructure';
import { MiCodeAlreadyExists } from '@manufacturing-instructions/application/exceptions';
import { ManufacturingInstruction } from '@manufacturing-instructions/domain/manufacturing-instruction.aggregate';
import { ManufacturingInstructionRepository } from '@manufacturing-instructions/domain/service/manufacturing-instruction.repository';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Prisma } from '@prisma/client';

import {
  ManufacturingInstructionMapper,
  ManufacturingInstructionRecord,
  MiComponentRecord,
} from './manufacturing-instruction.mapper';

type MiWithComposition = Prisma.ManufacturingInstructionGetPayload<{
  include: { components: { include: { materials: true } } };
}>;

// In the order the aggregate's arrays defined, recorded as `position` —
// Prisma guarantees no order on an `include` without an `orderBy`.
export const MI_COMPOSITION_INCLUDE = {
  components: {
    orderBy: { position: 'asc' },
    include: { materials: { orderBy: { position: 'asc' } } },
  },
} as const;

function toRecord(record: MiWithComposition): ManufacturingInstructionRecord {
  return {
    id: record.id,
    miCode: record.miCode,
    standardLength: record.standardLength,
    productId: record.productId,
    productName: record.productName,
    productCode: record.productCode,
    components: record.components.map((component) => ({
      componentId: component.componentId,
      name: component.name,
      materials: component.materials.map((material) => ({
        materialId: material.materialId,
        name: material.name,
      })),
    })),
  };
}

function toNestedCreate(components: MiComponentRecord[]) {
  return components.map((component, componentPosition) => ({
    componentId: component.componentId,
    name: component.name,
    position: componentPosition,
    materials: {
      create: component.materials.map((material, materialPosition) => ({
        materialId: material.materialId,
        name: material.name,
        position: materialPosition,
      })),
    },
  }));
}

/**
 * `ModelDelegate<ManufacturingInstructionRecord>` by hand: an MI's aggregate
 * spans three tables (`manufacturing_instruction`, `…_component`,
 * `…_material`). Built per call from `txHost.tx`, so it runs inside the
 * transaction `PrismaEntityRepository.save()` opened (ADR 0007). Its
 * registration instant is stamped from the `Clock` (a `TunableClock` on the
 * test stack), never the database's `now()`.
 */
class ManufacturingInstructionDelegate implements ModelDelegate<ManufacturingInstructionRecord> {
  constructor(
    private readonly db: Prisma.TransactionClient,
    private readonly clock: Clock,
  ) {}

  async findUnique(args: {
    where: { id: string };
  }): Promise<ManufacturingInstructionRecord | null> {
    const record = await this.db.manufacturingInstruction.findUnique({
      where: args.where,
      include: MI_COMPOSITION_INCLUDE,
    });
    return record ? toRecord(record) : null;
  }

  async upsert(args: {
    where: { id: string };
    create: ManufacturingInstructionRecord;
    update: Omit<ManufacturingInstructionRecord, 'id'>;
  }): Promise<ManufacturingInstructionRecord> {
    const { where, create, update } = args;
    // The aggregate holds its composition whole: the stored one is replaced
    // by it, rows cascading.
    await this.db.manufacturingInstructionComponent.deleteMany({
      where: { manufacturingInstructionId: where.id },
    });
    const saved = await this.db.manufacturingInstruction.upsert({
      where,
      create: {
        id: create.id,
        miCode: create.miCode,
        standardLength: create.standardLength,
        productId: create.productId,
        productName: create.productName,
        productCode: create.productCode,
        createdAt: this.clock.now(),
        components: { create: toNestedCreate(create.components) },
      },
      update: {
        miCode: update.miCode,
        standardLength: update.standardLength,
        productId: update.productId,
        productName: update.productName,
        productCode: update.productCode,
        components: { create: toNestedCreate(update.components) },
      },
      include: MI_COMPOSITION_INCLUDE,
    });
    return toRecord(saved);
  }

  async delete(args: {
    where: { id: string };
  }): Promise<ManufacturingInstructionRecord> {
    const record = await this.db.manufacturingInstruction.delete({
      where: args.where,
      include: MI_COMPOSITION_INCLUDE,
    });
    return toRecord(record);
  }
}

@Injectable()
export class PrismaManufacturingInstructionRepository
  extends PrismaEntityRepository<
    ManufacturingInstruction,
    ManufacturingInstructionRecord
  >
  implements ManufacturingInstructionRepository
{
  constructor(
    txHost: TransactionHost<TransactionalAdapterPrisma<PrismaService>>,
    dispatcher: DomainEventDispatcher,
    private readonly clock: Clock,
  ) {
    super(txHost, dispatcher);
  }

  protected delegate(): ModelDelegate<ManufacturingInstructionRecord> {
    return new ManufacturingInstructionDelegate(this.txHost.tx, this.clock);
  }

  /**
   * The unique index on `mi_code` is the backstop for the handlers' check:
   * an MI code another MI took past it is the same `MiCodeAlreadyExists`.
   */
  async save(entity: ManufacturingInstruction): Promise<void> {
    try {
      await super.save(entity);
    } catch (error) {
      if (isUniqueViolationOnMiCode(error)) {
        throw MiCodeAlreadyExists.withMiCode(entity.miCode());
      }
      throw error;
    }
  }

  protected toDomain(
    record: ManufacturingInstructionRecord,
  ): ManufacturingInstruction {
    return ManufacturingInstructionMapper.toDomain(record);
  }

  protected toPersistence(
    entity: ManufacturingInstruction,
  ): ManufacturingInstructionRecord {
    return ManufacturingInstructionMapper.toPersistence(entity);
  }

  async findByMiCode(miCode: MiCode): Promise<ManufacturingInstruction | null> {
    const record = await this.txHost.tx.manufacturingInstruction.findUnique({
      where: { miCode: miCode.asString() },
      include: MI_COMPOSITION_INCLUDE,
    });
    return record ? this.toDomain(toRecord(record)) : null;
  }

  // `FOR UPDATE` on the caller's transaction (its unit of work), then read
  // on it: what registering or deleting a standard BOM, and editing or
  // deleting the MI, hold — against which pinning a daily BOM reads the MI
  // `FOR SHARE` (`PrismaManufacturingInstructionReadRepository`).
  async getLocked(id: Identity): Promise<ManufacturingInstruction> {
    const locked = await this.txHost.tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "manufacturing_instruction"
       WHERE "id" = ${id.asString()}
         FOR UPDATE`;
    if (locked.length === 0) {
      throw EntityNotFound.withId(id);
    }
    return this.get(id);
  }
}

// Through the `PrismaPg` driver adapter, P2002 names the columns at
// `meta.driverAdapterError.cause.constraint.fields` (as `boms`'
// `isUniqueViolationOnOrderNumber` reads it).
function isUniqueViolationOnMiCode(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const meta = error.meta as
    | {
        driverAdapterError?: {
          cause?: { constraint?: { fields?: string[] } };
        };
      }
    | undefined;
  return (meta?.driverAdapterError?.cause?.constraint?.fields ?? []).some(
    (field) => field.replaceAll('"', '') === 'mi_code',
  );
}
