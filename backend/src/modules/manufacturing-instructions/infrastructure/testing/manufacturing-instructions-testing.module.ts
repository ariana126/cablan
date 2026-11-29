import { Module } from '@nestjs/common';

import { ManufacturingInstructionsTestFixtures } from './manufacturing-instructions-test-fixtures';
import { ManufacturingInstructionsTestingController } from './manufacturing-instructions-testing.controller';

/**
 * The manufacturing-instructions module's testing-support endpoint (issue
 * #142's legacy standard BOMs). `AppModule` mounts it only at
 * `NODE_ENV === 'test'`, beside framework's `TestingModule`, like
 * `BomsTestingModule`. The registration goes through the `CommandBus`, whose
 * handler `ManufacturingInstructionsModule` provides.
 */
@Module({
  controllers: [ManufacturingInstructionsTestingController],
  providers: [ManufacturingInstructionsTestFixtures],
})
export class ManufacturingInstructionsTestingModule {}
