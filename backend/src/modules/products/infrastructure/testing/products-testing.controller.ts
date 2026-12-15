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
      'Store a product coded with any text, in a folder or at the root — or, without a code, as before the product tree: no full name, at the root',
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

  @Post('tree-code-backfill')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Give every folder and product a tmp code, as the automatic_tree_codes migration did',
  })
  async backfillTreeCodes(): Promise<void> {
    await this.fixtures.backfillTreeCodes();
  }
}
