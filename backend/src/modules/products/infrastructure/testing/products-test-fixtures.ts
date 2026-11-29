import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ComponentNotRegistered,
  MaterialNotRegistered,
} from '@products/application/exceptions';
import { ComponentName } from '@products/domain/value/component-name.vo';
import { MaterialName } from '@products/domain/value/material-name.vo';
import { ProductName } from '@products/domain/value/product-name.vo';

import { brandBackfillSql } from './brand-backfill';
import { LegacyProductDto } from './dto/legacy-product.dto';
import { productTreeBackfillSql } from './product-tree-backfill';

/**
 * State no client can reach any more (the product tree), set up for an
 * external test runner: products stored before the tree — no code, no full
 * name, at the root, a name others may share — and the carry-over that gives
 * them their place. Mounted only at `NODE_ENV=test` (`ProductsTestingModule`).
 *
 * A pre-tree product cannot be built through the `Product` aggregate, which
 * requires a code, so it is written as the old code wrote it: the row and its
 * composition, every name resolved to a registered component or material, no
 * event and no audit entry.
 */
@Injectable()
export class ProductsTestFixtures {
  constructor(private readonly prisma: PrismaService) {}

  async legacyProduct(body: LegacyProductDto): Promise<string> {
    const components: Prisma.ProductComponentCreateWithoutProductInput[] = [];
    for (const [position, component] of body.components.entries()) {
      const componentName = ComponentName.fromString(component.name).asString();
      const master = await this.prisma.component.findUnique({
        where: { name: componentName },
      });
      if (master === null) {
        throw ComponentNotRegistered.withName(componentName);
      }
      const materials: Prisma.ProductMaterialCreateWithoutProductComponentInput[] =
        [];
      for (const [
        materialPosition,
        material,
      ] of component.materials.entries()) {
        const materialName = MaterialName.fromString(material.name).asString();
        const row = await this.prisma.material.findUnique({
          where: { name: materialName },
        });
        if (row === null) {
          throw MaterialNotRegistered.withName(materialName);
        }
        materials.push({
          materialId: row.id,
          name: row.name,
          position: materialPosition,
        });
      }
      components.push({
        componentId: master.id,
        name: master.name,
        position,
        materials: { create: materials },
      });
    }
    const product = await this.prisma.product.create({
      data: {
        name: ProductName.fromString(body.name).asString(),
        components: { create: components },
      },
      select: { id: true },
    });
    return product.id;
  }

  /** The `product_tree_backfill` migration's SQL, run again: idempotent. */
  async backfillTree(): Promise<void> {
    await this.prisma.$executeRawUnsafe(productTreeBackfillSql());
  }

  /**
   * Issue #142: the `brand_into_product_name` migration's SQL, run again —
   * each legacy standard BOM's brand moved into its product's name.
   * Idempotent.
   */
  async backfillBrands(): Promise<void> {
    await this.prisma.$executeRawUnsafe(brandBackfillSql());
  }
}
