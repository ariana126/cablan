import { Module } from '@nestjs/common';

import { ProductsTestFixtures } from './products-test-fixtures';
import { ProductsTestingController } from './products-testing.controller';

/**
 * The products module's testing-support endpoints (the product tree's
 * carry-over). `AppModule` mounts it only at `NODE_ENV === 'test'`, beside
 * framework's `TestingModule`, like `BomsTestingModule`.
 */
@Module({
  controllers: [ProductsTestingController],
  providers: [ProductsTestFixtures],
})
export class ProductsTestingModule {}
