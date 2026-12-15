import { randomUUID } from 'node:crypto';

import { DomainEventDispatcher } from '@framework/application';
import {
  ModelDelegate,
  PrismaEntityRepository,
  PrismaService,
} from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Prisma } from '@prisma/client';
import { ProductFamilyNameTaken } from '@products/application/exceptions';
import { ProductFamily } from '@products/domain/product-family.aggregate';
import { ProductFamilyRepository } from '@products/domain/service/product-family.repository';

import {
  ProductFamilyMapper,
  ProductFamilyRecord,
} from './product-family.mapper';
import { isUniqueViolationOn } from './product-tree-unique-violation';

const SELECT = {
  id: true,
  name: true,
  attributes: {
    select: { attributeId: true, treePosition: true, namePosition: true },
  },
  allowedLists: {
    select: {
      attributeId: true,
      branch: true,
      values: {
        select: { valueId: true, showInName: true },
        orderBy: { position: 'asc' },
      },
    },
    orderBy: { position: 'asc' },
  },
} satisfies Prisma.ProductFamilySelect;

/**
 * A family with its attributes and allowed values in one read and one write,
 * within the transaction `PrismaEntityRepository` opened. Nothing refers to
 * the rows below it, so a save replaces them all.
 */
class ProductFamilyDelegate implements ModelDelegate<ProductFamilyRecord> {
  constructor(private readonly db: Prisma.TransactionClient) {}

  findUnique(args: {
    where: { id: string };
  }): Promise<ProductFamilyRecord | null> {
    return this.db.productFamily.findUnique({ ...args, select: SELECT });
  }

  async upsert({
    where,
    create,
  }: {
    where: { id: string };
    create: ProductFamilyRecord;
  }): Promise<ProductFamilyRecord> {
    const { id, name, attributes, allowedLists } = create;
    await this.db.productFamily.upsert({
      where,
      create: { id, name },
      update: { name },
    });
    await this.db.productFamilyAttribute.deleteMany({
      where: { familyId: id },
    });
    // Their values go with them.
    await this.db.productFamilyAllowedList.deleteMany({
      where: { familyId: id },
    });
    await this.db.productFamilyAttribute.createMany({
      data: attributes.map((attribute) => ({ ...attribute, familyId: id })),
    });
    const lists = allowedLists.map((list) => ({ ...list, id: randomUUID() }));
    await this.db.productFamilyAllowedList.createMany({
      data: lists.map(({ id: listId, attributeId, branch }, position) => ({
        id: listId,
        familyId: id,
        attributeId,
        branch,
        position,
      })),
    });
    await this.db.productFamilyAllowedValue.createMany({
      data: lists.flatMap(({ id: listId, values }) =>
        values.map((value, position) => ({ ...value, listId, position })),
      ),
    });
    return create;
  }

  delete(args: { where: { id: string } }): Promise<ProductFamilyRecord> {
    return this.db.productFamily.delete({ ...args, select: SELECT });
  }
}

@Injectable()
export class PrismaProductFamilyRepository
  extends PrismaEntityRepository<ProductFamily, ProductFamilyRecord>
  implements ProductFamilyRepository
{
  constructor(
    txHost: TransactionHost<TransactionalAdapterPrisma<PrismaService>>,
    dispatcher: DomainEventDispatcher,
  ) {
    super(txHost, dispatcher);
  }

  /** The unique index on the name is the backstop of the handlers' check. */
  async save(entity: ProductFamily): Promise<void> {
    try {
      await super.save(entity);
    } catch (error) {
      if (isUniqueViolationOn(error, ['name'])) {
        throw ProductFamilyNameTaken.of(entity.definition().name().asString());
      }
      throw error;
    }
  }

  protected delegate(): ModelDelegate<ProductFamilyRecord> {
    return new ProductFamilyDelegate(this.txHost.tx);
  }

  protected toDomain(record: ProductFamilyRecord): ProductFamily {
    return ProductFamilyMapper.toDomain(record);
  }

  protected toPersistence(entity: ProductFamily): ProductFamilyRecord {
    return ProductFamilyMapper.toPersistence(entity);
  }

  async list(): Promise<ProductFamily[]> {
    const records = await this.txHost.tx.productFamily.findMany({
      select: SELECT,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return records.map((record) => this.toDomain(record));
  }

  async findByName(name: string): Promise<ProductFamily | null> {
    const record = await this.txHost.tx.productFamily.findUnique({
      where: { name },
      select: SELECT,
    });
    return record === null ? null : this.toDomain(record);
  }
}
