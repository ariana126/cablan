import {
  Identity,
  PRODUCTION_OVERSIGHT_ROLES,
  PRODUCTION_ROLES,
  Role,
  UserRoleProvider,
} from '@framework/domain';
import {
  AuthenticatedUser,
  CurrentUser,
  domainErrorSchema,
  EntityNotFoundSchema,
  JwtAuthGuard,
  JwtUnauthorizedSchema,
  RecordHasDependentsSchema,
  renderXlsxWorkbook,
  Roles,
  RolesGuard,
  ValidationErrorSchema,
  xlsxAttachment,
  xlsxDownloadResponse,
} from '@framework/infrastructure';
import { DeleteStandardBomCommand } from '@manufacturing-instructions/application/commands/delete-standard-bom/delete-standard-bom.command';
import { EditStandardBomCommand } from '@manufacturing-instructions/application/commands/edit-standard-bom/edit-standard-bom.command';
import { RegisterStandardBomCommand } from '@manufacturing-instructions/application/commands/register-standard-bom/register-standard-bom.command';
import { ExportStandardBomsQuery } from '@manufacturing-instructions/application/queries/export-standard-boms/export-standard-boms.query';
import { StandardBomExportResult } from '@manufacturing-instructions/application/queries/export-standard-boms/standard-bom-export.read-model';
import { GetStandardBomReportDetailQuery } from '@manufacturing-instructions/application/queries/get-standard-bom-report-detail/get-standard-bom-report-detail.query';
import { StandardBomReportDetail } from '@manufacturing-instructions/application/queries/get-standard-bom-report-detail/standard-bom-report-detail.read-model';
import { ListStandardBomsQuery } from '@manufacturing-instructions/application/queries/list-standard-boms/list-standard-boms.query';
import { StandardBomReadModel } from '@manufacturing-instructions/application/queries/list-standard-boms/standard-bom.read-model';
import { ReportStandardBomsQuery } from '@manufacturing-instructions/application/queries/report-standard-boms/report-standard-boms.query';
import { StandardBomReportPage } from '@manufacturing-instructions/application/queries/report-standard-boms/standard-bom-report.read-model';
import { StandardBomFilterOptionsQuery } from '@manufacturing-instructions/application/queries/standard-bom-filter-options/standard-bom-filter-options.query';
import { StandardBomFilterOptions } from '@manufacturing-instructions/application/queries/standard-bom-filter-options/standard-bom-filter-options.read-model';
import {
  buildStandardBomExportGrid,
  STANDARD_BOM_EXPORT_FILE_NAME,
} from '@manufacturing-instructions/infrastructure/spreadsheet/standard-bom-export-grid';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { ExportStandardBomsDto } from './dto/export-standard-boms.dto';
import { RegisterStandardBomDto } from './dto/register-standard-bom.dto';
import { ReportStandardBomsDto } from './dto/report-standard-boms.dto';
import { UpdateStandardBomDto } from './dto/update-standard-bom.dto';

const StandardBomCompositionSchema = {
  type: 'array',
  items: {
    properties: {
      id: { type: 'string', example: '550e8400-e29b-41d4-a716-446655440001' },
      name: { type: 'string', example: 'Bolt' },
      materials: {
        type: 'array',
        items: {
          properties: {
            id: {
              type: 'string',
              example: '550e8400-e29b-41d4-a716-446655440002',
            },
            name: { type: 'string', example: 'Steel Rod' },
            weight: { type: 'number', example: 150 },
          },
        },
      },
    },
  },
} as const;

// A standard BOM weighs its MI's lines (ADR 0011): its MI code, standard
// length and product are read through its MI. `isCurrent` is «جاری» — the
// newest registered of its MI — never `active` («فعال», the sales flag).
const StandardBomSchema = {
  properties: {
    id: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440003',
    },
    manufacturingInstructionId: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440004',
    },
    miCode: { type: 'string', example: '1234' },
    standardLength: { type: 'number', example: 305 },
    active: { type: 'boolean', example: true },
    description: { type: 'string', example: 'Standard for network cables' },
    productId: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440000',
    },
    // Its MI's product's full name and full code (the product tree); the
    // code is null only before the tree's carry-over.
    productName: { type: 'string', example: 'شبکه UTP مس 0.42 LEGRAND' },
    productCode: { type: 'string', nullable: true, example: '02/003/4/001/7' },
    components: StandardBomCompositionSchema,
    registeredAt: {
      type: 'string',
      format: 'date-time',
      example: '2026-12-01T08:00:00.000Z',
    },
    isCurrent: { type: 'boolean', example: true },
  },
} as const;

const StandardBomReportItemSchema = {
  properties: {
    id: { type: 'string', example: '550e8400-e29b-41d4-a716-446655440003' },
    miCode: { type: 'string', example: '1001' },
    productName: {
      type: 'string',
      example: 'کابل شبکه U/UTP 0.42 LEGRAND',
    },
    active: { type: 'boolean', example: true },
    manufacturingInstructionId: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440004',
    },
    registeredAt: {
      type: 'string',
      format: 'date-time',
      example: '2026-12-01T08:00:00.000Z',
    },
    isCurrent: { type: 'boolean', example: true },
  },
} as const;

const StandardBomReportPageSchema = {
  properties: {
    items: { type: 'array', items: StandardBomReportItemSchema },
    total: { type: 'number', example: 4 },
  },
} as const;

const StandardBomFilterOptionsSchema = {
  properties: {
    activeStatuses: {
      type: 'array',
      items: { type: 'boolean' },
      example: [true, false],
    },
    productNames: {
      type: 'array',
      items: { type: 'string' },
      example: ['کابل شبکه U/UTP 0.42 LEGRAND'],
    },
    componentNames: {
      type: 'array',
      items: { type: 'string' },
      example: ['مغزی'],
    },
    miCodes: {
      type: 'array',
      items: { type: 'string' },
      example: ['1001'],
    },
  },
} as const;

const StandardBomDetailSchema = {
  properties: {
    id: { type: 'string', example: '550e8400-e29b-41d4-a716-446655440003' },
    manufacturingInstructionId: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440004',
    },
    miCode: { type: 'string', example: '1001' },
    productName: {
      type: 'string',
      example: 'کابل شبکه U/UTP 0.42 LEGRAND',
    },
    standardLength: { type: 'number', example: 305 },
    active: { type: 'boolean', example: true },
    description: {
      type: 'string',
      nullable: true,
      example: 'بررسی کیفیت اولیه',
    },
    registeredAt: {
      type: 'string',
      format: 'date-time',
      example: '2026-12-01T08:00:00.000Z',
    },
    isCurrent: { type: 'boolean', example: true },
    components: StandardBomCompositionSchema,
    totalWeight: { type: 'number', example: 23 },
  },
} as const;

// Registering or editing: the weights must weigh exactly its MI's lines.
const StandardBomWeightsProblemResponse = {
  description:
    'The body is malformed, names no MI, or its weights miss, repeat or stray from its MI’s lines',
  schema: {
    oneOf: [
      ValidationErrorSchema,
      domainErrorSchema(
        'standard-bom-manufacturing-instruction-not-found',
        'Standard BOM Manufacturing Instruction Not Found',
        400,
        'No manufacturing instruction with id 550e8400-e29b-41d4-a716-446655440004 exists',
        {
          manufacturingInstructionId: {
            type: 'string',
            example: '550e8400-e29b-41d4-a716-446655440004',
          },
        },
      ),
      domainErrorSchema(
        'standard-bom-weight-missing',
        'Standard BOM Weight Missing',
        400,
        'A standard BOM weighs every line of its MI; missing: مغزی/مس',
        {
          missing: {
            type: 'array',
            example: [{ componentName: 'مغزی', materialName: 'مس' }],
          },
        },
      ),
      domainErrorSchema(
        'standard-bom-line-not-in-mi',
        'Standard BOM Line Not In MI',
        400,
        "Material 550e8400-e29b-41d4-a716-446655440002 of component 550e8400-e29b-41d4-a716-446655440001 is not a line of the standard BOM's MI",
        {
          componentId: {
            type: 'string',
            example: '550e8400-e29b-41d4-a716-446655440001',
          },
          materialId: {
            type: 'string',
            example: '550e8400-e29b-41d4-a716-446655440002',
          },
        },
      ),
      domainErrorSchema(
        'standard-bom-weight-repeated',
        'Standard BOM Weight Repeated',
        400,
        'Material 550e8400-e29b-41d4-a716-446655440002 of component 550e8400-e29b-41d4-a716-446655440001 is weighed twice',
        {
          componentId: {
            type: 'string',
            example: '550e8400-e29b-41d4-a716-446655440001',
          },
          materialId: {
            type: 'string',
            example: '550e8400-e29b-41d4-a716-446655440002',
          },
        },
      ),
    ],
  },
};

// An edit is refused while a daily BOM is pinned to it — but for the System
// Admin's (issue #126), unless it names another MI; a delete always is.
const RecordHasDependentsResponse = {
  description: 'A daily BOM is pinned to the standard BOM',
  schema: RecordHasDependentsSchema,
};

const ForbiddenResponse = {
  description: 'Not a System Admin, Management or Factory Manager user',
  schema: { properties: { title: { type: 'string', example: 'Forbidden' } } },
};

@ApiTags('Standard BOMs')
@ApiBearerAuth()
@Controller('standard-boms')
export class StandardBomController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly userRoleProvider: UserRoleProvider,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.Management, Role.FactoryManager)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      "Register a new standard BOM of an MI, weighing each of the MI's lines — the MI's current standard BOM from now, which pins the MI's daily BOMs still waiting for one",
  })
  @ApiCreatedResponse({
    description: 'Standard BOM registered successfully',
    schema: StandardBomSchema,
  })
  @ApiBadRequestResponse(StandardBomWeightsProblemResponse)
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  async register(
    @Body() body: RegisterStandardBomDto,
  ): Promise<StandardBomReadModel> {
    return this.commandBus.execute(
      new RegisterStandardBomCommand(
        Identity.fromString(body.manufacturingInstructionId),
        body.active,
        body.description,
        body.weights,
      ),
    );
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.Management, Role.FactoryManager)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      "Edit a standard BOM's weights, description and active flag — the System Admin's even while a daily BOM is pinned to it",
  })
  @ApiNoContentResponse({ description: 'Standard BOM updated successfully' })
  @ApiBadRequestResponse({
    description: `${StandardBomWeightsProblemResponse.description}, or names another MI`,
    schema: {
      oneOf: [
        ...StandardBomWeightsProblemResponse.schema.oneOf,
        domainErrorSchema(
          'standard-bom-manufacturing-instruction-immutable',
          'Standard BOM Manufacturing Instruction Immutable',
          400,
          'Standard BOM 550e8400-e29b-41d4-a716-446655440003 cannot move to manufacturing instruction 550e8400-e29b-41d4-a716-446655440004',
          {
            standardBomId: {
              type: 'string',
              example: '550e8400-e29b-41d4-a716-446655440003',
            },
            manufacturingInstructionId: {
              type: 'string',
              example: '550e8400-e29b-41d4-a716-446655440004',
            },
          },
        ),
      ],
    },
  })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: EntityNotFoundSchema })
  @ApiConflictResponse(RecordHasDependentsResponse)
  async update(
    @Param('id') id: string,
    @Body() body: UpdateStandardBomDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    // The caller's current role, never a token claim — as `RolesGuard` reads
    // it: the System Admin may correct a standard BOM in use (issue #126).
    const editorRole = await this.userRoleProvider.getRole(user.id);
    await this.commandBus.execute(
      new EditStandardBomCommand(
        Identity.fromString(id),
        editorRole,
        body.description,
        body.active,
        body.weights,
        body.manufacturingInstructionId === undefined
          ? undefined
          : Identity.fromString(body.manufacturingInstructionId),
      ),
    );
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.Management, Role.FactoryManager)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a Standard BOM' })
  @ApiNoContentResponse({ description: 'Standard BOM deleted successfully' })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: EntityNotFoundSchema })
  @ApiConflictResponse(RecordHasDependentsResponse)
  async delete(@Param('id') id: string): Promise<void> {
    await this.commandBus.execute(
      new DeleteStandardBomCommand(Identity.fromString(id)),
    );
  }

  // Open to the QC inspector too: the daily-BOM form reads the chosen MI
  // code's composition from it (issue #130).
  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...PRODUCTION_ROLES)
  @ApiForbiddenResponse({ description: 'Not a production role' })
  @ApiOperation({
    summary:
      "List the registered standard BOMs — every one, or one MI's — by MI code, then in registration order («به ترتیب ثبت»)",
  })
  @ApiQuery({
    name: 'manufacturingInstructionId',
    required: false,
    description: "Only this MI's standard BOMs",
  })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiOkResponse({
    schema: { type: 'array', items: StandardBomSchema },
  })
  async list(
    @Query('manufacturingInstructionId', new ParseUUIDPipe({ optional: true }))
    manufacturingInstructionId?: string,
  ): Promise<StandardBomReadModel[]> {
    return this.queryBus.execute(
      new ListStandardBomsQuery(manufacturingInstructionId),
    );
  }

  // The report, its export, filter options and detail are open to the
  // Reporter ("گزارشگیر") — the report is exactly what that role exists to
  // read — but not to the QC inspector, whose «گزارشات» folder is gone
  // (issue #130).
  @Post('report')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...PRODUCTION_OVERSIGHT_ROLES)
  @ApiForbiddenResponse({
    description: 'Not a production role, or the QC inspector',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Search standard BOMs with pagination, Excel-style filters and productName sort, paginated and projected to the list view',
  })
  @ApiOkResponse({ schema: StandardBomReportPageSchema })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  async report(
    @Body() body: ReportStandardBomsDto,
  ): Promise<StandardBomReportPage> {
    return this.queryBus.execute(
      new ReportStandardBomsQuery(
        body.page,
        body.pageSize,
        undefined,
        body.filters?.activeStatuses,
        body.filters?.productNames,
        body.filters?.componentNames,
        body.filters?.miCodes,
        body.sortBy,
        body.sortDir,
      ),
    );
  }

  // Open to the same roles as `report()` above: this
  // is "خروجی اکسل آنالیز های استاندارد", the Reporter's download. The query
  // returns the export set; shaping it into rows and writing the workbook is
  // presentation, so it happens here, mirroring `boms/`'s own `export()`. See
  // src/modules/manufacturing-instructions/CLAUDE.md.
  @Post('report/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...PRODUCTION_OVERSIGHT_ROLES)
  @ApiForbiddenResponse({
    description: 'Not a production role, or the QC inspector',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Export every standard BOM matching the given filters, unpaginated, as an .xlsx workbook in the chosen row layout',
  })
  @ApiOkResponse(xlsxDownloadResponse(STANDARD_BOM_EXPORT_FILE_NAME))
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  async export(@Body() body: ExportStandardBomsDto): Promise<StreamableFile> {
    const result: StandardBomExportResult = await this.queryBus.execute(
      new ExportStandardBomsQuery({
        activeStatuses: body.filters?.activeStatuses,
        productNames: body.filters?.productNames,
        componentNames: body.filters?.componentNames,
        miCodes: body.filters?.miCodes,
      }),
    );
    const workbook = await renderXlsxWorkbook(
      buildStandardBomExportGrid(result.items, body.format),
    );
    return xlsxAttachment(workbook, STANDARD_BOM_EXPORT_FILE_NAME);
  }

  @Get('report/filter-options')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...PRODUCTION_OVERSIGHT_ROLES)
  @ApiForbiddenResponse({
    description: 'Not a production role, or the QC inspector',
  })
  @ApiOperation({
    summary:
      'List every distinct filterable value across all registered standard BOMs, unfiltered',
  })
  @ApiOkResponse({ schema: StandardBomFilterOptionsSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  async filterOptions(): Promise<StandardBomFilterOptions> {
    return this.queryBus.execute(new StandardBomFilterOptionsQuery());
  }

  @Get('report/detail/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...PRODUCTION_OVERSIGHT_ROLES)
  @ApiForbiddenResponse({
    description: 'Not a production role, or the QC inspector',
  })
  @ApiOperation({
    summary:
      "Get a single standard BOM's full detail by its id, including its weighed composition, total weight and whether it is current",
  })
  @ApiOkResponse({ schema: StandardBomDetailSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiNotFoundResponse({ schema: EntityNotFoundSchema })
  async detail(@Param('id') id: string): Promise<StandardBomReportDetail> {
    return this.queryBus.execute(
      new GetStandardBomReportDetailQuery(Identity.fromString(id)),
    );
  }
}
