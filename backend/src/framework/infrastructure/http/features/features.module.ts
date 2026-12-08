import { DynamicModule, Module } from '@nestjs/common';

import { FeatureFlags } from './feature-flags';
import { FeaturesController } from './features.controller';

/**
 * `GET /features`. In framework rather than in a toggled module, so it
 * answers while that module is off — which is the point of asking.
 */
@Module({})
export class FeaturesModule {
  static register(flags: FeatureFlags): DynamicModule {
    return {
      module: FeaturesModule,
      controllers: [FeaturesController],
      providers: [{ provide: FeatureFlags, useValue: flags }],
    };
  }
}
