import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { LegacyStandardBomDto } from './dto/legacy-standard-bom.dto';
import { ManufacturingInstructionsTestFixtures } from './manufacturing-instructions-test-fixtures';

// Test-harness plumbing, like framework's `TestingController`: it mounts only
// under NODE_ENV=test (see AppModule), needs no sign-in, and is called by
// nothing but an external test runner setting up a precondition.
@SkipThrottle()
@ApiTags('Testing')
@Controller('testing/standard-boms')
export class ManufacturingInstructionsTestingController {
  constructor(
    private readonly fixtures: ManufacturingInstructionsTestFixtures,
  ) {}

  @Post('legacy-standard-boms')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Register a standard BOM as before issue #142: as POST /standard-boms does, with the brand kept as its legacy_brand for the brand carry-over (POST /testing/products/brand-backfill). A bearer token names who its audit entry is written as',
  })
  async legacyStandardBom(
    @Body() body: LegacyStandardBomDto,
  ): Promise<{ id: string }> {
    return { id: await this.fixtures.legacyStandardBom(body) };
  }
}
