import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { AuditLoggingTestFixtures } from './audit-logging-test-fixtures';
import { LegacyAuditEntryDto } from './dto/legacy-audit-entry.dto';

// Test-harness plumbing, like framework's `TestingController`: it mounts only
// under NODE_ENV=test (see AppModule), needs no sign-in, and is called by
// nothing but an external test runner setting up a precondition.
@SkipThrottle()
@ApiTags('Testing')
@Controller('testing/audit-log')
export class AuditLoggingTestingController {
  constructor(private readonly fixtures: AuditLoggingTestFixtures) {}

  @Post('legacy-entries')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Write an audit entry as an earlier version of the app wrote it (issue #142: a standard BOM edit with a brand line), as the user the username names (404 if none)',
  })
  async legacyEntry(
    @Body() body: LegacyAuditEntryDto,
  ): Promise<{ id: string }> {
    return { id: await this.fixtures.legacyEntry(body) };
  }
}
