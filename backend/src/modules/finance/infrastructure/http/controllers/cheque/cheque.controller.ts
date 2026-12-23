import { ChequeList } from '@finance/application/queries/cheque.read-model';
import { ListChequesQuery } from '@finance/application/queries/list-cheques/list-cheques.query';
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

import { ChequeListView } from './dto/cheque.view';

/**
 * «چک‌های دریافتی» (finance area 8): every split cheque received since the
 * start date, whatever its state. Read-only.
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
export class ChequeController {
  private readonly logger = new Logger(ChequeController.name);

  constructor(private readonly queryBus: QueryBus) {}

  @Get('cheques')
  @ApiOperation({
    summary: 'The cheques received from the start date on, by due date',
  })
  @ApiOkResponse({ type: ChequeListView })
  async list(): Promise<ChequeListView> {
    const answer = await this.queryBus.execute<ListChequesQuery, ChequeList>(
      new ListChequesQuery(),
    );
    try {
      return ChequeListView.of(answer);
    } catch (error) {
      // An amount beyond a JSON number: the exception filter logs nothing for a 500.
      this.logger.error(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }
}
