import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { JwtAuthGuard } from '../jwt-auth.guard';
import { JwtUnauthorizedSchema } from '../swagger/error-schemas';
import { FeatureFlags } from './feature-flags';

export class FeaturesView {
  @ApiProperty({
    description: 'Whether the finance section («مالی») is on (FINANCE_ENABLED)',
  })
  finance: boolean;
}

/**
 * Which startup-toggled sections are on, for the client to show or hide them.
 * Open to whoever is signed in, whatever their role, like identity's `me`.
 */
@ApiTags('Features')
@ApiBearerAuth()
@Controller('features')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
export class FeaturesController {
  constructor(private readonly flags: FeatureFlags) {}

  @Get()
  @ApiOperation({ summary: 'Which startup-toggled sections are on' })
  @ApiOkResponse({ type: FeaturesView })
  features(): FeaturesView {
    return { finance: this.flags.finance };
  }
}
