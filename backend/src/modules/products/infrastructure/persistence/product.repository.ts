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
import { Product } from '@products/domain/product.aggregate';
import { ProductRepository } from '@products/domain/service/product.repository';

import { ProductMapper, ProductRecord } from './product.mapper';

const SELECT = {
  id: true,
  name: true,
  folderId: true,
  code: true,
  fullName: true,
  fullCode: true,
  naming: true,
  familyId: true,
  attributeValues: { select: { attributeId: true, valueId: true } },
} satisfies Prisma.ProductSelect;

/** Registration order. */
const ORDER = [
  { createdAt: 'asc' },
  { id: 'asc' },
] satisfies Prisma.ProductOrderByWithRelationInput[];

/**
 * A product with its attribute values in one read and one write.
 *
 * Built per call from `txHost.tx`, so it never opens a transaction of its
 * own: `upsert` runs inside the one `PrismaEntityRepository.save()` opened,
 * and commits or rolls back with the product's events' subscribers (ADR
 * 0007).
 */
class ProductDelegate implements ModelDelegate<ProductRecord> {
  constructor(private readonly db: Prisma.TransactionClient) {}

  findUnique(args: { where: { id: string } }): Promise<ProductRecord | null> {
    return this.db.product.findUnique({ ...args, select: SELECT });
  }

  async upsert({
    where,
    create,
  }: {
    where: { id: string };
    create: ProductRecord;
  }): Promise<ProductRecord> {
    const { attributeValues, ...row } = create;
    await this.db.product.upsert({ where, create: row, update: row });
    // A value is never changed, only added: an attribute its family takes, or
    // all of them when a product without a family is given one.
    await this.db.productAttributeValue.createMany({
      data: attributeValues.map((value) => ({ ...value, productId: row.id })),
      skipDuplicates: true,
    });
    return create;
  }

  delete(args: { where: { id: string } }): Promise<ProductRecord> {
    return this.db.product.delete({ ...args, select: SELECT });
  }
}

/**
 * Full names and full codes are unique in the database too, deferred to
 * commit — outside any `save()`: `ProductsExceptionMapper` translates that
 * refusal.
 */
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

  protected delegate(): ModelDelegate<ProductRecord> {
    return new ProductDelegate(this.txHost.tx);
  }

  protected toDomain(record: ProductRecord): Product {
    return ProductMapper.toDomain(record);
  }

  protected toPersistence(entity: Product): ProductRecord {
    return ProductMapper.toPersistence(entity);
  }

  list(): Promise<Product[]> {
    return this.where({});
  }

  inFolder(folderId: Identity | null): Promise<Product[]> {
    return this.where({ folderId: folderId?.asString() ?? null });
  }

  inFolders(folderIds: readonly Identity[]): Promise<Product[]> {
    return this.where({
      folderId: { in: folderIds.map((id) => id.asString()) },
    });
  }

  inFamilies(familyIds: readonly Identity[]): Promise<Product[]> {
    return this.where({
      familyId: { in: familyIds.map((id) => id.asString()) },
    });
  }

  async countByFamily(): Promise<ReadonlyMap<string, number>> {
    const counts = await this.txHost.tx.product.groupBy({
      by: ['familyId'],
      where: { familyId: { not: null } },
      _count: true,
    });
    return new Map(
      counts.map(({ familyId, _count }) => [familyId as string, _count]),
    );
  }

  async findByFullName(fullName: string): Promise<Product | null> {
    const [product] = await this.withFullNames([fullName]);
    return product ?? null;
  }

  withFullNames(fullNames: readonly string[]): Promise<Product[]> {
    // A row not yet carried over has no stored full name: its name is it, at
    // the root.
    const among = { in: [...fullNames] };
    return this.where({
      OR: [
        { fullName: among },
        { fullName: null, folderId: null, name: among },
      ],
    });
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

  private async where(where: Prisma.ProductWhereInput): Promise<Product[]> {
    const records = await this.txHost.tx.product.findMany({
      where,
      select: SELECT,
      orderBy: ORDER,
    });
    return records.map((record) => this.toDomain(record));
  }
}
