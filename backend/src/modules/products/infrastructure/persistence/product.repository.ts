import { DomainEventDispatcher } from '@framework/application';
import { Identity } from '@framework/domain';
import {
  ModelDelegate,
  PrismaEntityRepository,
  PrismaService,
} from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Prisma } from '@prisma/client';
import { ProductTreeCodeTaken } from '@products/domain/exceptions/product-tree-code-taken.exception';
import { ProductTreeNameTaken } from '@products/domain/exceptions/product-tree-name-taken.exception';
import { Product } from '@products/domain/product.aggregate';
import { ProductRepository } from '@products/domain/service/product.repository';

import { ProductMapper, ProductRecord } from './product.mapper';
import { isUniqueViolationOn } from './product-tree-unique-violation';

function toRecord(record: Prisma.ProductGetPayload<object>): ProductRecord {
  return {
    id: record.id,
    name: record.name,
    folderId: record.folderId,
    code: record.code,
    fullName: record.fullName,
    fullCode: record.fullCode,
    naming: record.naming,
  };
}

/**
 * `ModelDelegate<ProductRecord>` implemented by hand rather than returned
 * as `tx.product` directly: the row carries timestamps the domain never
 * sees, so this adapter reshapes every result into the flat `ProductRecord`
 * `ProductMapper` expects.
 *
 * Built per call from `txHost.tx`, so it never opens a transaction of its
 * own: `upsert` runs inside the one `PrismaEntityRepository.save()` opened,
 * and commits or rolls back with the product's events' subscribers (ADR
 * 0007).
 */
class ProductDelegate implements ModelDelegate<ProductRecord> {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async findUnique(args: {
    where: { id: string };
  }): Promise<ProductRecord | null> {
    const record = await this.db.product.findUnique({ where: args.where });
    return record ? toRecord(record) : null;
  }

  async upsert(args: {
    where: { id: string };
    create: ProductRecord;
    update: Omit<ProductRecord, 'id'>;
  }): Promise<ProductRecord> {
    const { where, create, update } = args;
    const saved = await this.db.product.upsert({
      where,
      create: {
        id: create.id,
        name: create.name,
        folderId: create.folderId,
        code: create.code,
        fullName: create.fullName,
        fullCode: create.fullCode,
        naming: create.naming,
      },
      update: {
        name: update.name,
        folderId: update.folderId,
        code: update.code,
        fullName: update.fullName,
        fullCode: update.fullCode,
        naming: update.naming,
      },
    });
    return toRecord(saved);
  }

  async delete(args: { where: { id: string } }): Promise<ProductRecord> {
    const record = await this.db.product.delete({ where: args.where });
    return toRecord(record);
  }
}

@Injectable()
export class PrismaProductRepository
  extends PrismaEntityRepository<Product, ProductRecord>
  implements ProductRepository
{
  constructor(
    txHost: TransactionHost<TransactionalAdapterPrisma<PrismaService>>,
    dispatcher: DomainEventDispatcher,
  ) {
    super(txHost, dispatcher);
  }

  /**
   * The handlers check the sibling namespace under the parent's lock; this
   * is the backstop for a write that got past it. The partial unique
   * indexes on (folder_id, name) and (folder_id, code) refuse it at once,
   * and it surfaces as the same 409 the check gives. (A product's name or
   * code clashing with a *folder's* has no index — only the lock holds it.)
   * Full names and codes are unique too, but deferred to commit:
   * `ProductsExceptionMapper` translates that refusal.
   */
  async save(entity: Product): Promise<void> {
    try {
      await super.save(entity);
    } catch (error) {
      if (isUniqueViolationOn(error, ['folder_id', 'name'])) {
        throw ProductTreeNameTaken.of(entity.name().asString());
      }
      const code = entity.code();
      if (code !== null && isUniqueViolationOn(error, ['folder_id', 'code'])) {
        throw ProductTreeCodeTaken.of(code.asString());
      }
      throw error;
    }
  }

  protected delegate(): ModelDelegate<ProductRecord> {
    return new ProductDelegate(this.txHost.tx);
  }

  protected toDomain(record: ProductRecord): Product {
    return ProductMapper.toDomain(record);
  }

  protected toPersistence(entity: Product): ProductRecord {
    return ProductMapper.toPersistence(entity);
  }

  async list(): Promise<Product[]> {
    const records = await this.txHost.tx.product.findMany();
    return records.map((record) => this.toDomain(toRecord(record)));
  }

  async inFolder(folderId: Identity | null): Promise<Product[]> {
    const records = await this.txHost.tx.product.findMany({
      where: { folderId: folderId?.asString() ?? null },
    });
    return records.map((record) => this.toDomain(toRecord(record)));
  }

  async inFolders(folderIds: readonly Identity[]): Promise<Product[]> {
    if (folderIds.length === 0) {
      return [];
    }
    const records = await this.txHost.tx.product.findMany({
      where: { folderId: { in: folderIds.map((id) => id.asString()) } },
    });
    return records.map((record) => this.toDomain(toRecord(record)));
  }

  async findByFullName(fullName: string): Promise<Product | null> {
    // A row not yet carried over has no stored full name: its name is it,
    // at the root.
    const record = await this.txHost.tx.product.findFirst({
      where: {
        OR: [{ fullName }, { fullName: null, folderId: null, name: fullName }],
      },
    });
    return record ? this.toDomain(toRecord(record)) : null;
  }

  async lockForEdit(productIds: readonly Identity[]): Promise<void> {
    if (productIds.length === 0) {
      return;
    }
    // In id order, so two editors locking overlapping sets never deadlock.
    await this.txHost.tx.$queryRaw`
      SELECT "id" FROM "product"
       WHERE "id" IN (${Prisma.join(productIds.map((id) => id.asString()))})
       ORDER BY "id"
         FOR UPDATE`;
  }

  async lockForSnapshot(productId: Identity): Promise<void> {
    await this.txHost.tx.$queryRaw`
      SELECT "id" FROM "product" WHERE "id" = ${productId.asString()} FOR SHARE`;
  }
}
