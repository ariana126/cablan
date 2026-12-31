import { AuditLogFilterOptionsQuery } from '@audit-logging/application/queries/audit-log-filter-options/audit-log-filter-options.query';
import { AuditLogFilterOptions } from '@audit-logging/application/queries/audit-log-filter-options/audit-log-filter-options.read-model';
import { AuditLogChanges } from '@audit-logging/application/queries/get-audit-log-changes/audit-log-changes.read-model';
import { GetAuditLogChangesQuery } from '@audit-logging/application/queries/get-audit-log-changes/get-audit-log-changes.query';
import { AuditLogPage } from '@audit-logging/application/queries/list-audit-log/audit-log.read-model';
import { ListAuditLogQuery } from '@audit-logging/application/queries/list-audit-log/list-audit-log.query';
import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { Identity, Role, UserRoleProvider } from '@framework/domain';
import {
  AuthenticatedUser,
  CurrentUser,
  EntityNotFoundSchema,
  JwtAuthGuard,
  JwtUnauthorizedSchema,
  Roles,
  RolesGuard,
  ValidationErrorSchema,
} from '@framework/infrastructure';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { ListAuditLogDto } from './dto/list-audit-log.dto';

// Not `as const`, unlike this codebase's other controller-local schema
// constants (e.g. `BomController`'s `BomSchema`): an `enum` array under a
// top-level `as const` becomes a `readonly` tuple, which the Swagger
// `SchemaObject` type rejects (`Role`-based schemas elsewhere sidestep this
// by building their `enum` from `Object.values(Role)`, a plain mutable
// array, rather than a literal one).
const AuditLogEntrySchema = {
  properties: {
    id: { type: 'string', example: '550e8400-e29b-41d4-a716-446655440000' },
    occurredAt: { type: 'string', example: '2026-06-22T09:45:00.000Z' },
    actorName: { type: 'string', example: 'مصطفی' },
    recordType: {
      type: 'string',
      enum: Object.values(AuditRecordType),
      example: 'StandardBom',
    },
    recordId: {
      type: 'string',
      example: '66666666-6666-6666-6666-666666666666',
    },
    action: {
      type: 'string',
      enum: Object.values(AuditAction),
      example: 'Edited',
    },
    shift: {
      type: 'object',
      nullable: true,
      description:
        'The factory shift the entry happened in, by the calendar as it stands now; null where no program covers it',
      required: ['date', 'name'],
      properties: {
        date: {
          type: 'string',
          description: 'The Jalali date the shift day started on',
          example: '1405/10/16',
        },
        name: { type: 'string', example: 'شب' },
      },
    },
  },
};

const AuditLogPageSchema = {
  properties: {
    items: { type: 'array', items: AuditLogEntrySchema },
    total: { type: 'number', example: 10 },
  },
};

const AuditLogChangesSchema = {
  properties: {
    changes: {
      type: 'array',
      items: {
        properties: {
          field: { type: 'string', example: 'standardLength' },
          previousValue: { type: 'string', example: '305' },
          newValue: { type: 'string', example: '310' },
        },
      },
    },
    // The reference a reader identifies the record by, beside its changes;
    // `null` for every entry but a daily BOM's review entries (Approved, Rejected,
    // ReturnedToPending, and the retired ApprovalRevoked).
    subject: {
      type: 'object',
      nullable: true,
      description:
        'The reference the record is identified by (e.g. a daily BOM’s tracking number); null when the entry has none',
      properties: {
        field: { type: 'string', example: 'trackingNumber' },
        value: { type: 'string', example: 'TRK-3005' },
      },
    },
  },
};

const AuditLogFilterOptionsSchema = {
  properties: {
    actors: { type: 'array', items: { type: 'string' }, example: ['مصطفی'] },
    recordTypes: {
      type: 'array',
      items: {
        type: 'string',
        enum: Object.values(AuditRecordType),
      },
      example: ['Bom', 'StandardBom'],
    },
    actions: {
      type: 'array',
      items: { type: 'string', enum: Object.values(AuditAction) },
      example: ['Registered', 'Edited', 'Deleted'],
    },
  },
};

const ForbiddenResponse = {
  description: 'Not a System Admin or Factory Manager',
  schema: { properties: { title: { type: 'string', example: 'Forbidden' } } },
};

@ApiTags('Audit Log')
@ApiBearerAuth()
@Controller('audit-log')
export class AuditLogController {
  constructor(
    private readonly queryBus: QueryBus,
    private readonly roles: UserRoleProvider,
  ) {}

  // The reader's current role, looked up like `RolesGuard` does (never from
  // the token): some record types are the System Admin's alone
  // (`recordTypesHiddenFrom`).
  private viewerRole(reader: AuthenticatedUser): Promise<Role | null> {
    return this.roles.getRole(reader.id);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.FactoryManager)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Search the system-wide audit log of mutating events across every module, newest first; Proforma entries for the System Admin only',
  })
  @ApiOkResponse({ schema: AuditLogPageSchema })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  async list(
    @Body() body: ListAuditLogDto,
    @CurrentUser() reader: AuthenticatedUser,
  ): Promise<AuditLogPage> {
    const viewerRole = await this.viewerRole(reader);
    return this.queryBus.execute(
      new ListAuditLogQuery(
        body.page,
        body.pageSize,
        {
          actors: body.filters?.actors,
          recordTypes: body.filters?.recordTypes,
          actions: body.filters?.actions,
          recordId: body.filters?.recordId,
          from:
            body.filters?.from === undefined
              ? undefined
              : new Date(body.filters.from),
          to:
            body.filters?.to === undefined
              ? undefined
              : new Date(body.filters.to),
          // `@IsOptional()` lets a `null` through.
          shifts: body.filters?.shifts ?? undefined,
        },
        viewerRole,
      ),
    );
  }

  @Get('filter-options')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.FactoryManager)
  @ApiOperation({
    summary:
      'List every distinct filterable value across the audit log, unfiltered but for what only Proforma entries carry, left out for every reader but the System Admin',
  })
  @ApiOkResponse({ schema: AuditLogFilterOptionsSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  async filterOptions(
    @CurrentUser() reader: AuthenticatedUser,
  ): Promise<AuditLogFilterOptions> {
    return this.queryBus.execute(
      new AuditLogFilterOptionsQuery(await this.viewerRole(reader)),
    );
  }

  @Get(':id/changes')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.FactoryManager)
  @ApiOperation({
    summary:
      "Get a single audit log entry's field-level changes, and the reference its record is identified by",
  })
  @ApiOkResponse({ schema: AuditLogChangesSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: EntityNotFoundSchema })
  async changes(
    @Param('id') id: string,
    @CurrentUser() reader: AuthenticatedUser,
  ): Promise<AuditLogChanges> {
    return this.queryBus.execute(
      new GetAuditLogChangesQuery(
        Identity.fromString(id),
        await this.viewerRole(reader),
      ),
    );
  }
}
