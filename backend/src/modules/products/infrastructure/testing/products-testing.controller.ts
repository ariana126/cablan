import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { LegacyFolderDto } from './dto/legacy-folder.dto';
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
      'Store a manually named product without a family, coded with any text, in a folder or at the root — or, without a code, as before the product tree: no full name, at the root',
  })
  async legacyProduct(@Body() body: LegacyProductDto): Promise<{ id: string }> {
    return { id: await this.fixtures.legacyProduct(body) };
  }

  @Post('legacy-folders')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Store a folder coded with any text, in a folder or at the root',
  })
  async legacyFolder(@Body() body: LegacyFolderDto): Promise<{ id: string }> {
    return { id: await this.fixtures.legacyFolder(body) };
  }

  @Post('classification-carry-over')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Put every product at the root, without a family, its full name marked with " *" and coded TMP-<n>, and delete every folder, as the product_classification_carry_over migration did',
  })
  async carryOver(): Promise<void> {
    await this.fixtures.carryOver();
  }
}
