import { ListProformasQuery } from '@finance/application/queries/list-proformas/list-proformas.query';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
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

import { ProformaListView, ProformaView } from './dto/proforma.view';

/** «پیش‌فاکتورها»: the sales pro-formas, read live from Nosa (ADR 0012). */
@ApiTags('Finance')
@ApiBearerAuth()
@Controller('finance/proformas')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...FINANCE_ROLES)
@ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
@ApiForbiddenResponse({
  description: 'The signed-in user’s role may not do this',
})
export class ProformaController {
  private readonly logger = new Logger(ProformaController.name);

  constructor(private readonly queryBus: QueryBus) {}

  @Get()
  @ApiOperation({
    summary:
      'The series-20 pro-formas from the finance start date on, newest first',
  })
  @ApiOkResponse({ type: ProformaListView })
  @ApiServiceUnavailableResponse(SalesDataUnavailableResponse)
  async list(): Promise<ProformaListView> {
    const proformas = await this.queryBus.execute<
      ListProformasQuery,
      ProformaSummary[]
    >(new ListProformasQuery());
    try {
      return { items: proformas.map((proforma) => ProformaView.of(proforma)) };
    } catch (error) {
      // The exception filter answers an unmapped error with a bare 500 and
      // logs nothing, so the reason is logged here.
      this.logger.error(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }
}
