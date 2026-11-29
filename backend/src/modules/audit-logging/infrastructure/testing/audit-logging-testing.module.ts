import { Module } from '@nestjs/common';

import { AuditLoggingTestFixtures } from './audit-logging-test-fixtures';
import { AuditLoggingTestingController } from './audit-logging-testing.controller';

/**
 * The audit-logging module's testing-support endpoint (issue #142's legacy
 * entries). `AppModule` mounts it only at `NODE_ENV === 'test'`, beside
 * framework's `TestingModule`, like `BomsTestingModule`.
 */
@Module({
  controllers: [AuditLoggingTestingController],
  providers: [AuditLoggingTestFixtures],
})
export class AuditLoggingTestingModule {}
