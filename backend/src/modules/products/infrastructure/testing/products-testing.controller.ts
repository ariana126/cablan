import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { LegacyProductDto } from './dto/legacy-product.dto';
import { ProductsTestFixtures } from './products-test-fixtures';

@SkipThrottle()
@ApiTags('Testing')
@Controller('testing/products')
export class ProductsTestingController {
  constructor(private readonly fixtures: ProductsTestFixtures) {}

  @Post('legacy-products')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Register a product as before the product tree: no code, no full name, at the root (its components and materials must be registered)',
  })
  async legacyProduct(@Body() body: LegacyProductDto): Promise<{ id: string }> {
    return { id: await this.fixtures.legacyProduct(body) };
  }

  @Post('tree-backfill')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Carry the products without a code over into the product tree, as the product_tree_backfill migration did (idempotent)',
  })
  async backfillTree(): Promise<void> {
    await this.fixtures.backfillTree();
  }

  @Post('brand-backfill')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      "Move each legacy standard BOM's brand to the end of its product's name, as the brand_into_product_name migration did (idempotent)",
  })
  async backfillBrands(): Promise<void> {
    await this.fixtures.backfillBrands();
  }
}
