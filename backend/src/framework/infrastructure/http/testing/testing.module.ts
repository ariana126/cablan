import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';

import { DiscoveredPostTruncateHooks } from './discovered-post-truncate-hooks';
import { TestingController } from './testing.controller';
import { TestingService } from './testing.service';

@Module({
  imports: [DiscoveryModule],
  controllers: [TestingController],
  providers: [TestingService, DiscoveredPostTruncateHooks],
})
export class TestingModule {}
