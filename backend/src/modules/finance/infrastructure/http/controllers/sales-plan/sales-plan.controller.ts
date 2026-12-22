import { GetSalesPlanQuery } from '@finance/application/queries/get-sales-plan/get-sales-plan.query';
import { SalesPlan } from '@finance/application/queries/sales-plan.read-model';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import {
  SalesDataUnavailableResponse,
  SalesPlanRefusalResponse,
} from '@finance/infrastructure/http/finance-schemas';
import { FINANCE_ROLES } from '@framework/domain';
import {
  JwtAuthGuard,
  JwtUnauthorizedSchema,
  Roles,
  RolesGuard,
} from '@framework/infrastructure';
import { Controller, Get, Logger, Query, UseGuards } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { SalesPlanView } from './dto/sales-plan.view';
import { SalesPlanQueryDto } from './dto/sales-plan-query.dto';

/**
 * «تراز فروش» (finance area 6): what sales brings in per Jalali month or
 * day, and everything left out of it. Read-only; the records behind every
 * figure come in the same answer, so a figure can't disagree with them.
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
export class SalesPlanController {
  private readonly logger = new Logger(SalesPlanController.name);

  constructor(private readonly queryBus: QueryBus) {}

  @Get('sales-plan')
  @ApiOperation({
    summary:
      'The sales cash plan by Jalali month or day: received money, cheques, firm and forecast amounts, and what is left out of them',
  })
  @ApiOkResponse({ type: SalesPlanView })
  @ApiBadRequestResponse(SalesPlanRefusalResponse)
  async plan(@Query() query: SalesPlanQueryDto): Promise<SalesPlanView> {
    const plan = await this.queryBus.execute<GetSalesPlanQuery, SalesPlan>(
      new GetSalesPlanQuery(
        query.by ?? 'month',
        dateOrNull(query.from),
        dateOrNull(query.to),
        query.detailCode ?? null,
      ),
    );
    try {
      return SalesPlanView.of(plan);
    } catch (error) {
      // An amount beyond a JSON number: the exception filter logs nothing for a 500.
      this.logger.error(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }
}

function dateOrNull(value: string | undefined): CalendarDate | null {
  return value === undefined ? null : CalendarDate.fromString(value);
}
