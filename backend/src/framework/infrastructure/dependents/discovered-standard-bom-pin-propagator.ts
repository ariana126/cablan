import {
  RegisteredStandardBom,
  StandardBomPinPropagator,
} from '@framework/application';
import { Injectable } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';

import { DiscoveredProviders } from './discovered-providers';

@Injectable()
export class DiscoveredStandardBomPinPropagators extends DiscoveredProviders<StandardBomPinPropagator> {
  constructor(discovery: DiscoveryService) {
    super(discovery, StandardBomPinPropagator, 'StandardBomPinPropagator');
  }
}

/**
 * What a module injecting `StandardBomPinPropagator` receives (ADR 0011): a
 * delegate to the one implementation the application holds — bound by the
 * module holding daily BOMs, which the module registering standard BOMs must
 * never import. It deliberately does not extend the port, so discovery never
 * mistakes it for that implementation.
 *
 * It fails closed: with none, or more than one, it throws rather than pin
 * nothing — a daily BOM left waiting for a standard BOM that was registered
 * would never be compared against it.
 */
@Injectable()
export class DelegatingStandardBomPinPropagator {
  constructor(
    private readonly discovered: DiscoveredStandardBomPinPropagators,
  ) {}

  async pinWaitingDailyBoms(registered: RegisteredStandardBom): Promise<void> {
    const found = [...this.discovered];
    if (found.length !== 1) {
      throw new Error(
        `Late pinning needs exactly one StandardBomPinPropagator, found ${found.length}`,
      );
    }
    await found[0].pinWaitingDailyBoms(registered);
  }
}
