import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { ProductName } from '@products/domain/value/product-name.vo';

import { LegacyProductDto } from './dto/legacy-product.dto';

/**
 * State no client can reach any more (the product tree), set up for an
 * external test runner: products stored before the tree — no code, no full
 * name, at the root, a name others may share. Mounted only at `NODE_ENV=test` (`ProductsTestingModule`).
 *
 * A pre-tree product cannot be built through the `Product` aggregate, which
 * requires a code, so it is written as the old code wrote it: the row alone
 * (a product holds no composition since ADR 0011), no event and no audit
 * entry.
 */
@Injectable()
export class ProductsTestFixtures {
  constructor(private readonly prisma: PrismaService) {}

  async legacyProduct(body: LegacyProductDto): Promise<string> {
    const product = await this.prisma.product.create({
      data: {
        name: ProductName.fromString(body.name).asString(),
      },
      select: { id: true },
    });
    return product.id;
  }
}
