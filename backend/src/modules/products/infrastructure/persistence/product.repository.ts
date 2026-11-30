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

import {
  ProductComponentRecord,
  ProductMapper,
  ProductRecord,
} from './product.mapper';
import { isUniqueViolationOn } from './product-tree-unique-violation';

// The full row shape `product.findUnique`/`upsert`/`delete` return once
// `components`/`materials` are included — used only inside this file to
// reshape a Prisma result into the flat `ProductRecord` the domain mapper
// expects.
type ProductWithComposition = Prisma.ProductGetPayload<{
  include: { components: { include: { materials: true } } };
}>;

// Components and materials come back in the order the aggregate's arrays
// defined, recorded as `position` by `toNestedCreate` below (issue #122) —
// Prisma guarantees no order on an `include` without an `orderBy`.
const COMPOSITION_INCLUDE = {
  components: {
    orderBy: { position: 'asc' },
    include: { materials: { orderBy: { position: 'asc' } } },
  },
} as const;

function toRecord(record: ProductWithComposition): ProductRecord {
  return {
    id: record.id,
    name: record.name,
    folderId: record.folderId,
    code: record.code,
    fullName: record.fullName,
    fullCode: record.fullCode,
    naming: record.naming,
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

function toNestedCreate(components: ProductComponentRecord[]) {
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
 * `ModelDelegate<ProductRecord>` implemented by hand rather than returned
 * as `tx.product` directly, unlike `PrismaComponentRepository`/
 * `PrismaMaterialRepository`: a product's aggregate spans three tables
 * (`product`, `product_component`, `product_material`), so this adapter is
 * what loads/saves the nested shape `ProductMapper` expects. See
 * `src/modules/products/CLAUDE.md`.
 *
 * Built per call from `txHost.tx`, so it never opens a transaction of its
 * own: `upsert` runs inside the one `PrismaEntityRepository.save()` opened,
 * and its delete-and-recreate commits or rolls back with the product's
 * events' subscribers (ADR 0007).
 */
class ProductDelegate implements ModelDelegate<ProductRecord> {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async findUnique(args: {
    where: { id: string };
  }): Promise<ProductRecord | null> {
    const record = await this.db.product.findUnique({
      where: args.where,
      include: COMPOSITION_INCLUDE,
    });
    return record ? toRecord(record) : null;
  }

  async upsert(args: {
    where: { id: string };
    create: ProductRecord;
    update: Omit<ProductRecord, 'id'>;
  }): Promise<ProductRecord> {
    const { where, create, update } = args;
    // `Product.updateComponents()` discards the previous composition in
    // full rather than merging with it — this mirrors that literally,
    // deleting the product's existing `product_component` rows (cascading
    // to `product_material`) before recreating the composition the
    // aggregate now holds. A no-op the first time a product is saved,
    // since nothing yet references its (not-yet-existing) id.
    await this.db.productComponent.deleteMany({
      where: { productId: where.id },
    });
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
        components: { create: toNestedCreate(create.components) },
      },
      update: {
        name: update.name,
        folderId: update.folderId,
        code: update.code,
        fullName: update.fullName,
        fullCode: update.fullCode,
        naming: update.naming,
        components: { create: toNestedCreate(update.components) },
      },
      include: COMPOSITION_INCLUDE,
    });
    return toRecord(saved);
  }

  async delete(args: { where: { id: string } }): Promise<ProductRecord> {
    // `onDelete: Cascade` on `product_component`/`product_material` removes
    // the rest of the composition; the master `Component`/`Material` rows
    // those lines point at are untouched — they are standalone aggregates
    // with their own lifecycle (see `Product.delete()`'s doc comment).
    const record = await this.db.product.delete({
      where: args.where,
      include: COMPOSITION_INCLUDE,
    });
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
    const records = await this.txHost.tx.product.findMany({
      include: COMPOSITION_INCLUDE,
    });
    return records.map((record) => this.toDomain(toRecord(record)));
  }

  async anyUsesMaterial(materialIds: readonly Identity[]): Promise<boolean> {
    const uses = await this.txHost.tx.productMaterial.count({
      where: { materialId: { in: materialIds.map((id) => id.asString()) } },
    });
    return uses > 0;
  }

  async inFolder(folderId: Identity | null): Promise<Product[]> {
    const records = await this.txHost.tx.product.findMany({
      where: { folderId: folderId?.asString() ?? null },
      include: COMPOSITION_INCLUDE,
    });
    return records.map((record) => this.toDomain(toRecord(record)));
  }

  async inFolders(folderIds: readonly Identity[]): Promise<Product[]> {
    if (folderIds.length === 0) {
      return [];
    }
    const records = await this.txHost.tx.product.findMany({
      where: { folderId: { in: folderIds.map((id) => id.asString()) } },
      include: COMPOSITION_INCLUDE,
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
      include: COMPOSITION_INCLUDE,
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
