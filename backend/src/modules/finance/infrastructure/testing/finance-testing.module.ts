import { DynamicModule, Module } from '@nestjs/common';

import { FinanceTestDataReset } from './finance-test-data-reset';
import { FinanceTestingController } from './finance-testing.controller';

/**
 * Finance's testing-support endpoints, over the in-memory sales data and
 * start date `FinanceModule` binds on the test stack. `AppModule` mounts it
 * only at `NODE_ENV === 'test'` with finance on, handing it the very
 * `FinanceModule` it imports, so both share one instance.
 */
@Module({})
export class FinanceTestingModule {
  static register(finance: DynamicModule): DynamicModule {
    return {
      module: FinanceTestingModule,
      imports: [finance],
      controllers: [FinanceTestingController],
      providers: [FinanceTestDataReset],
    };
  }
}
