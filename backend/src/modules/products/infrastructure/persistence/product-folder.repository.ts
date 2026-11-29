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
import { ProductTreeCodeTaken } from '@products/domain/exceptions/product-tree-code-taken.exception';
import { ProductTreeNameTaken } from '@products/domain/exceptions/product-tree-name-taken.exception';
import { ProductFolder } from '@products/domain/product-folder.aggregate';
import { ProductFolderRepository } from '@products/domain/service/product-folder.repository';
import { TreePath, TreeSegment } from '@products/domain/value/tree-path.vo';

import {
  ProductFolderMapper,
  ProductFolderRecord,
} from './product-folder.mapper';
import { isUniqueViolationOn } from './product-tree-unique-violation';

const SELECT = { id: true, parentId: true, name: true, code: true } as const;

@Injectable()
export class PrismaProductFolderRepository
  extends PrismaEntityRepository<ProductFolder, ProductFolderRecord>
  implements ProductFolderRepository
{
  constructor(
    txHost: TransactionHost<TransactionalAdapterPrisma<PrismaService>>,
    dispatcher: DomainEventDispatcher,
  ) {
    super(txHost, dispatcher);
  }

  /**
   * The backstop for a sibling write past the parent's lock: the unique
   * indexes on (parent_id, name) and (parent_id, code), NULLS NOT DISTINCT,
   * refuse it as the same 409 the check gives.
   */
  async save(entity: ProductFolder): Promise<void> {
    try {
      await super.save(entity);
    } catch (error) {
      if (isUniqueViolationOn(error, ['parent_id', 'name'])) {
        throw ProductTreeNameTaken.of(entity.name().asString());
      }
      if (isUniqueViolationOn(error, ['parent_id', 'code'])) {
        throw ProductTreeCodeTaken.of(entity.code().asString());
      }
      throw error;
    }
  }

  protected delegate(): ModelDelegate<ProductFolderRecord> {
    const folders = this.txHost.tx.productFolder;
    return {
      findUnique: (args) => folders.findUnique({ ...args, select: SELECT }),
      upsert: (args) => folders.upsert({ ...args, select: SELECT }),
      delete: (args) => folders.delete({ ...args, select: SELECT }),
    };
  }

  protected toDomain(record: ProductFolderRecord): ProductFolder {
    return ProductFolderMapper.toDomain(record);
  }

  protected toPersistence(entity: ProductFolder): ProductFolderRecord {
    return ProductFolderMapper.toPersistence(entity);
  }

  async list(): Promise<ProductFolder[]> {
    const records = await this.txHost.tx.productFolder.findMany({
      select: SELECT,
    });
    return records.map((record) => this.toDomain(record));
  }

  async childrenOf(parentId: Identity | null): Promise<ProductFolder[]> {
    const records = await this.txHost.tx.productFolder.findMany({
      where: { parentId: parentId?.asString() ?? null },
      select: SELECT,
    });
    return records.map((record) => this.toDomain(record));
  }

  async pathTo(folderId: Identity): Promise<TreePath> {
    // From the folder up to the root, one recursive query.
    const rows = await this.txHost.tx.$queryRaw<
      (TreeSegment & { depth: number })[]
    >`
      WITH RECURSIVE up AS (
        SELECT "id", "parent_id", "name", "code", 0 AS "depth"
          FROM "product_folder" WHERE "id" = ${folderId.asString()}
        UNION ALL
        SELECT f."id", f."parent_id", f."name", f."code", up."depth" + 1
          FROM "product_folder" f JOIN up ON f."id" = up."parent_id"
      )
      SELECT "id", "name", "code", "depth" FROM up ORDER BY "depth" DESC`;
    return TreePath.of(rows.map(({ id, name, code }) => ({ id, name, code })));
  }

  async subtreeOf(folderId: Identity): Promise<ProductFolder[]> {
    // Deepest first: each folder before its parent.
    const rows = await this.txHost.tx.$queryRaw<
      (ProductFolderRecord & { depth: number })[]
    >`
      WITH RECURSIVE down AS (
        SELECT "id", "parent_id", "name", "code", 0 AS "depth"
          FROM "product_folder" WHERE "id" = ${folderId.asString()}
        UNION ALL
        SELECT f."id", f."parent_id", f."name", f."code", down."depth" + 1
          FROM "product_folder" f JOIN down ON f."parent_id" = down."id"
      )
      SELECT "id", "parent_id" AS "parentId", "name", "code", "depth"
        FROM down ORDER BY "depth" DESC, "id"`;
    return rows.map(({ id, parentId, name, code }) =>
      this.toDomain({ id, parentId, name, code }),
    );
  }
}
