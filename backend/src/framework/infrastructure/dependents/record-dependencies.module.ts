import { RecordDependencies } from '@framework/application';
import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';

import { ApplyToRelatedRecordsResolver } from './apply-to-related-records.resolver';
import { DiscoveredCompositionChangePropagators } from './discovered-composition-change-propagators';
import { DiscoveredCompositionOrderPropagators } from './discovered-composition-order-propagators';
import { DiscoveredCorrectionPropagators } from './discovered-correction-propagators';
import { DiscoveredDependentsProbes } from './discovered-dependents-probes';

/**
 * Provides `RecordDependencies` (issue #94) over every `DependentsProbe`,
 * every `CorrectionPropagator` (issue #110), every
 * `CompositionOrderPropagator` (issue #122) and every
 * `CompositionChangePropagator` (issue #136) in the application. A feature
 * module whose handlers guard an edit or delete imports it; a module that
 * holds references or snapshots just lists its probe or propagator in its own
 * `providers`. Importing it from several modules shares one instance, as Nest
 * does for any module. It also gives the edit controllers
 * `ApplyToRelatedRecordsResolver`, the per-request role lookup behind an edit
 * route's `applyToRelatedRecords`.
 */
@Module({
  imports: [DiscoveryModule],
  providers: [
    ApplyToRelatedRecordsResolver,
    DiscoveredDependentsProbes,
    DiscoveredCorrectionPropagators,
    DiscoveredCompositionOrderPropagators,
    DiscoveredCompositionChangePropagators,
    {
      provide: RecordDependencies,
      useFactory: (
        probes: DiscoveredDependentsProbes,
        propagators: DiscoveredCorrectionPropagators,
        orderPropagators: DiscoveredCompositionOrderPropagators,
        changePropagators: DiscoveredCompositionChangePropagators,
      ) =>
        new RecordDependencies(
          probes,
          propagators,
          orderPropagators,
          changePropagators,
        ),
      inject: [
        DiscoveredDependentsProbes,
        DiscoveredCorrectionPropagators,
        DiscoveredCompositionOrderPropagators,
        DiscoveredCompositionChangePropagators,
      ],
    },
  ],
  exports: [RecordDependencies, ApplyToRelatedRecordsResolver],
})
export class RecordDependenciesModule {}
