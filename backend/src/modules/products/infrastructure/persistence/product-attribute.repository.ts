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
import { ProductAttributeNameTaken } from '@products/application/exceptions';
import { ProductAttribute } from '@products/domain/product-attribute.aggregate';
import { ProductAttributeRepository } from '@products/domain/service/product-attribute.repository';

import {
  ProductAttributeMapper,
  ProductAttributeRecord,
} from './product-attribute.mapper';
import { isUniqueViolationOn } from './product-tree-unique-violation';

const SELECT = {
  id: true,
  name: true,
  options: {
    select: { id: true, name: true },
    orderBy: { position: 'asc' },
  },
} satisfies Prisma.ProductAttributeSelect;

/**
 * An attribute with its values in one read and one write, within the
 * transaction `PrismaEntityRepository` opened. Values keep their rows: the
 * families allowing them and the products having them refer to those.
 */
class ProductAttributeDelegate implements ModelDelegate<ProductAttributeRecord> {
  constructor(private readonly db: Prisma.TransactionClient) {}

  findUnique(args: {
    where: { id: string };
  }): Promise<ProductAttributeRecord | null> {
    return this.db.productAttribute.findUnique({ ...args, select: SELECT });
  }

  async upsert({
    where,
    create: { id, name, options },
  }: {
    where: { id: string };
    create: ProductAttributeRecord;
  }): Promise<ProductAttributeRecord> {
    await this.db.productAttribute.upsert({
      where,
      create: { id, name },
      update: { name },
    });
    // The removed ones first: a new one may take the name of one of them.
    await this.db.productAttributeOption.deleteMany({
      where: { attributeId: id, id: { notIn: options.map((each) => each.id) } },
    });
    for (const [position, option] of options.entries()) {
      await this.db.productAttributeOption.upsert({
        where: { id: option.id },
        create: { ...option, attributeId: id, position },
        update: { name: option.name, position },
      });
    }
    return { id, name, options };
  }

  delete(args: { where: { id: string } }): Promise<ProductAttributeRecord> {
    return this.db.productAttribute.delete({ ...args, select: SELECT });
  }
}

@Injectable()
export class PrismaProductAttributeRepository
  extends PrismaEntityRepository<ProductAttribute, ProductAttributeRecord>
  implements ProductAttributeRepository
{
  constructor(
    txHost: TransactionHost<TransactionalAdapterPrisma<PrismaService>>,
    dispatcher: DomainEventDispatcher,
  ) {
    super(txHost, dispatcher);
  }

  /** The unique index on the name is the backstop of the handlers' check. */
  async save(entity: ProductAttribute): Promise<void> {
    try {
      await super.save(entity);
    } catch (error) {
      if (isUniqueViolationOn(error, ['name'])) {
        throw ProductAttributeNameTaken.of(entity.asNamed().name);
      }
      throw error;
    }
  }

  protected delegate(): ModelDelegate<ProductAttributeRecord> {
    return new ProductAttributeDelegate(this.txHost.tx);
  }

  protected toDomain(record: ProductAttributeRecord): ProductAttribute {
    return ProductAttributeMapper.toDomain(record);
  }

  protected toPersistence(entity: ProductAttribute): ProductAttributeRecord {
    return ProductAttributeMapper.toPersistence(entity);
  }

  async list(): Promise<ProductAttribute[]> {
    const records = await this.txHost.tx.productAttribute.findMany({
      select: SELECT,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return records.map((record) => this.toDomain(record));
  }

  async findByName(name: string): Promise<ProductAttribute | null> {
    const record = await this.txHost.tx.productAttribute.findUnique({
      where: { name },
      select: SELECT,
    });
    return record === null ? null : this.toDomain(record);
  }
}
