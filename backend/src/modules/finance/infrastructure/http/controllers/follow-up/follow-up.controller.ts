import { ListFollowUpsQuery } from '@finance/application/queries/list-follow-ups/list-follow-ups.query';
import { FollowUp } from '@finance/domain/value/follow-ups';
import { SalesDataUnavailableResponse } from '@finance/infrastructure/http/finance-schemas';
import { FINANCE_ROLES } from '@framework/domain';
import {
  JwtAuthGuard,
  JwtUnauthorizedSchema,
  Roles,
  RolesGuard,
} from '@framework/infrastructure';
import { Controller, Get, Logger, UseGuards } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { FollowUpListView } from './dto/follow-up.view';

/**
 * «پیگیری‌ها» (finance area 8): everything that needs someone now, for every
 * customer. Read-only: each item leads to the page where it is dealt with.
 */
@ApiTags('Finance')
@ApiBearerAuth()
@Controller('finance')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...FINANCE_ROLES)
@ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
@ApiForbiddenResponse({
  description: 'The signed-in user’s role may not do this',
})
@ApiServiceUnavailableResponse(SalesDataUnavailableResponse)
export class FollowUpController {
  private readonly logger = new Logger(FollowUpController.name);

  constructor(private readonly queryBus: QueryBus) {}

  @Get('follow-ups')
  @ApiOperation({
    summary:
      'Everything in finance that needs someone now, by kind, date, then amount',
  })
  @ApiOkResponse({ type: FollowUpListView })
  async list(): Promise<FollowUpListView> {
    const answer = await this.queryBus.execute<ListFollowUpsQuery, FollowUp[]>(
      new ListFollowUpsQuery(),
    );
    try {
      return FollowUpListView.of(answer);
    } catch (error) {
      // An amount beyond a JSON number: the exception filter logs nothing for a 500.
      this.logger.error(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }
}
