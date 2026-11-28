import { CompositionChangePropagator } from '@framework/application';
import { Injectable } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';

import { DiscoveredProviders } from './discovered-providers';

/**
 * Every `CompositionChangePropagator` provider in the application (issue
 * #136), found and guarded the same way as the dependents probes and the
 * other propagators.
 */
@Injectable()
export class DiscoveredCompositionChangePropagators extends DiscoveredProviders<CompositionChangePropagator> {
  constructor(discovery: DiscoveryService) {
    super(
      discovery,
      CompositionChangePropagator,
      'CompositionChangePropagator',
    );
  }
}
