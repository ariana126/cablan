import { PostTruncateHook } from '@framework/domain';
import { Injectable } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';

import { DiscoveredProviders } from '../../dependents/discovered-providers';

/**
 * Every `PostTruncateHook` provider in the application — identity's default
 * admin re-seed, finance's in-memory test data — found and guarded as
 * `DiscoveredProviders` describes. A module adds one by listing a provider
 * that extends the port.
 */
@Injectable()
export class DiscoveredPostTruncateHooks extends DiscoveredProviders<PostTruncateHook> {
  constructor(discovery: DiscoveryService) {
    super(discovery, PostTruncateHook, 'PostTruncateHook');
  }
}
