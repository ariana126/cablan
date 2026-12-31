import { Identity, Role } from '@framework/domain';
import {
  JwtAuthGuard,
  JwtUnauthorizedSchema,
  Roles,
  RolesGuard,
  ValidationErrorSchema,
} from '@framework/infrastructure';
import { DeleteQcExecutionCommand } from '@maintenance/application/commands/delete-qc-execution/delete-qc-execution.command';
import { GetQcDashboardQuery } from '@maintenance/application/queries/get-qc-dashboard/get-qc-dashboard.query';
import { QcDashboardReadModel } from '@maintenance/application/queries/get-qc-dashboard/qc-dashboard.read-model';
import { GetQcExecutionFilterOptionsQuery } from '@maintenance/application/queries/get-qc-execution-filter-options/get-qc-execution-filter-options.query';
import { QcExecutionFilterOptionsReadModel } from '@maintenance/application/queries/get-qc-execution-filter-options/qc-execution-filter-options.read-model';
import {
  GetQcExecutionHistoryQuery,
  QcExecutionHistoryCriteria,
} from '@maintenance/application/queries/get-qc-execution-history/get-qc-execution-history.query';
import { QcExecutionHistoryReadModel } from '@maintenance/application/queries/get-qc-execution-history/qc-execution-history.read-model';
import { QC_MANAGER_ROLES } from '@maintenance/domain/value/qc-roles';
import { ForbiddenResponse } from '@maintenance/infrastructure/http/maintenance-schemas';
import {
  QcExecutionFilterOptionsSchema,
  QcExecutionHistorySchema,
  QcExecutionNotFoundSchema,
} from '@maintenance/infrastructure/http/qc-schemas';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { QcDashboard } from './dto/qc-dashboard.dto';
import { QcDashboardRequestDto } from './dto/qc-dashboard-request.dto';
import {
  QcExecutionIdParams,
  QcExecutionSearchDto,
} from './dto/qc-execution-search.dto';

/**
 * «سوابق فعالیت‌های QC» (issue #119): every QC record, read by the managers;
 * only the System Admin deletes one. Its dashboard (issue #145) reads the
 * same records as visits.
 */
@ApiTags('QC Executions')
@ApiBearerAuth()
@Controller('qc-executions')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...QC_MANAGER_ROLES)
@ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
@ApiForbiddenResponse(ForbiddenResponse)
export class QcExecutionController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  // A POST only because a selection of shifts doesn't fit a URL: it reads.
  @Post('search')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'The QC records the filters admit, newest first, each with its interval since the previous record of its equipment and activity, and their counts',
  })
  @ApiOkResponse({ schema: QcExecutionHistorySchema })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  async history(
    @Body() body: QcExecutionSearchDto,
  ): Promise<QcExecutionHistoryReadModel> {
    return this.queryBus.execute(
      new GetQcExecutionHistoryQuery(criteriaOf(body)),
    );
  }

  @Post('dashboard')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'The inspection monitoring dashboard: visits (the records of one submission, or one record made on its own), intervals between them per equipment and activity, and each inspector’s work, over the shifts or range asked for',
  })
  @ApiOkResponse({ type: QcDashboard })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  async dashboard(
    @Body() body: QcDashboardRequestDto,
  ): Promise<QcDashboardReadModel> {
    return this.queryBus.execute(
      new GetQcDashboardQuery({
        ...criteriaOf(body),
        preset: body.preset ?? null,
      }),
    );
  }

  @Get('filter-options')
  @ApiOperation({
    summary:
      'What the QC records’ filters offer: every piece of equipment, the QC catalog and everyone who made a record',
  })
  @ApiOkResponse({ schema: QcExecutionFilterOptionsSchema })
  async filterOptions(): Promise<QcExecutionFilterOptionsReadModel> {
    return this.queryBus.execute(new GetQcExecutionFilterOptionsQuery());
  }

  @Delete(':id')
  @Roles(Role.SystemAdmin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Delete one QC record; intervals, counts and last executions follow the records left',
  })
  @ApiNoContentResponse({ description: 'QC record deleted' })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiNotFoundResponse({ schema: QcExecutionNotFoundSchema })
  async delete(@Param() params: QcExecutionIdParams): Promise<void> {
    await this.commandBus.execute(
      new DeleteQcExecutionCommand(Identity.fromString(params.id)),
    );
  }
}

/** A body's filters as both reads take them: what is not sent is `null`. */
function criteriaOf(body: QcExecutionSearchDto): QcExecutionHistoryCriteria {
  return {
    from: body.from ? new Date(body.from) : null,
    to: body.to ? new Date(body.to) : null,
    shifts:
      body.shifts?.map((shift) => ({ date: shift.date, name: shift.name })) ??
      null,
    equipmentId: idOrNull(body.equipmentId),
    activityId: idOrNull(body.activityId),
    performedById: idOrNull(body.performedById),
    trackingNumber: body.trackingNumber ?? null,
  };
}

function idOrNull(id: string | undefined): Identity | null {
  return id ? Identity.fromString(id) : null;
}
