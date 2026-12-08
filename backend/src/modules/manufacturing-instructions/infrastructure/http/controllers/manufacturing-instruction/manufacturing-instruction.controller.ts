import { ApplyToRelatedRecords } from '@framework/application';
import {
  Identity,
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
  Roles,
  RolesGuard,
  ValidationErrorSchema,
} from '@framework/infrastructure';
import { DeleteManufacturingInstructionCommand } from '@manufacturing-instructions/application/commands/delete-manufacturing-instruction/delete-manufacturing-instruction.command';
import { EditManufacturingInstructionCommand } from '@manufacturing-instructions/application/commands/edit-manufacturing-instruction/edit-manufacturing-instruction.command';
import { RegisterManufacturingInstructionCommand } from '@manufacturing-instructions/application/commands/register-manufacturing-instruction/register-manufacturing-instruction.command';
import { GetManufacturingInstructionQuery } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction/get-manufacturing-instruction.query';
import { GetManufacturingInstructionDependentsQuery } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction-dependents/get-manufacturing-instruction-dependents.query';
import { ManufacturingInstructionDependents } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction-dependents/manufacturing-instruction-dependents.read-model';
import { ListManufacturingInstructionsQuery } from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/list-manufacturing-instructions.query';
import {
  ManufacturingInstructionList,
  ManufacturingInstructionReadModel,
} from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { StandardLength } from '@manufacturing-instructions/domain/value/standard-length.vo';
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

import { RegisterManufacturingInstructionDto } from './dto/register-manufacturing-instruction.dto';
import { UpdateManufacturingInstructionDto } from './dto/update-manufacturing-instruction.dto';

const UUID = '550e8400-e29b-41d4-a716-446655440000';

const ManufacturingInstructionSchema = {
  properties: {
    id: { type: 'string', example: UUID },
    miCode: { type: 'string', example: 'MI-100' },
    standardLength: { type: 'number', example: 305 },
    productId: { type: 'string', example: UUID },
    productName: { type: 'string', example: 'شبکه UTP مس 0.42 LEGRAND' },
    productCode: { type: 'string', nullable: true, example: '02/003/4/001/7' },
    components: {
      type: 'array',
      items: {
        properties: {
          componentId: { type: 'string', example: UUID },
          name: { type: 'string', example: 'مغزی' },
          materials: {
            type: 'array',
            items: {
              properties: {
                materialId: { type: 'string', example: UUID },
                name: { type: 'string', example: 'مس' },
              },
            },
          },
        },
      },
    },
    standardBomCount: { type: 'number', example: 2 },
    currentStandardBomId: { type: 'string', nullable: true, example: UUID },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
} as const;

const id = (name: string) => ({ [name]: { type: 'string', example: UUID } });

const MiProblemsResponse = {
  description:
    'The body is malformed, or names a product or catalog entry that does not exist, or a composition the MI cannot hold',
  schema: {
    oneOf: [
      ValidationErrorSchema,
      domainErrorSchema(
        'manufacturing-instruction-product-not-found',
        'Manufacturing Instruction Product Not Found',
        400,
        `No product with id ${UUID} exists`,
        id('productId'),
      ),
      domainErrorSchema(
        'manufacturing-instruction-must-have-at-least-one-component',
        'Manufacturing Instruction Must Have At Least One Component',
        400,
        'A manufacturing instruction must have at least one component',
      ),
      domainErrorSchema(
        'manufacturing-instruction-component-must-have-at-least-one-material',
        'Manufacturing Instruction Component Must Have At Least One Material',
        400,
        `Component ${UUID} must have at least one material`,
        id('componentId'),
      ),
      domainErrorSchema(
        'manufacturing-instruction-component-not-found',
        'Manufacturing Instruction Component Not Found',
        400,
        `No component with id ${UUID} is registered`,
        id('componentId'),
      ),
      domainErrorSchema(
        'manufacturing-instruction-material-not-found',
        'Manufacturing Instruction Material Not Found',
        400,
        `No material with id ${UUID} is registered`,
        id('materialId'),
      ),
      domainErrorSchema(
        'mi-composition-duplicate-entry',
        'MI Composition Duplicate Entry',
        400,
        'Component مغزی would be in the manufacturing instruction twice',
        {
          componentName: { type: 'string', example: 'مغزی' },
          materialName: { type: 'string', example: 'مس' },
        },
      ),
    ],
  },
};

// Editing only: the corrections of an MI in use (issues #110, #136).
const MiCorrectionProblemsResponse = {
  description:
    'As registering, or a correction names a line the MI does not hold, claims one twice, or leaves an added line unweighed in a standard BOM',
  schema: {
    oneOf: [
      ...MiProblemsResponse.schema.oneOf,
      domainErrorSchema(
        'manufacturing-instruction-composition-entry-not-found',
        'Manufacturing Instruction Composition Entry Not Found',
        400,
        `No component with id ${UUID} exists in this manufacturing instruction's composition`,
        id('entryId'),
      ),
      domainErrorSchema(
        'mi-composition-entry-claimed-twice',
        'MI Composition Entry Claimed Twice',
        400,
        `Component ${UUID} of the manufacturing instruction is kept or replaced by more than one entry`,
        id('entryId'),
      ),
      domainErrorSchema(
        'standard-weight-required',
        'Standard Weight Required',
        400,
        `Standard weights are required: standard BOM ${UUID} has no standard weight for material قلع of component مغزی`,
        {
          missing: {
            type: 'array',
            example: [
              {
                standardBomId: UUID,
                registeredAt: '2026-12-01T08:00:00.000Z',
                componentName: 'مغزی',
                materialName: 'قلع',
              },
            ],
          },
          unknownStandardBomIds: { type: 'array', example: [UUID] },
        },
      ),
    ],
  },
};

const MiCodeAlreadyExistsSchema = domainErrorSchema(
  'mi-code-already-exists',
  'MI Code Already Exists',
  409,
  'A manufacturing instruction already exists with MI code MI-100',
  { miCode: { type: 'string', example: 'MI-100' } },
);

// Issue #147: the dependents the 409 `record-has-dependents` carries, the
// very same shape, so the confirmation and the refusal read alike.
const ManufacturingInstructionDependentsSchema = {
  required: ['dependents'],
  properties: {
    dependents: {
      ...RecordHasDependentsSchema.properties.dependents,
      example: [
        { kind: 'standard-bom', count: 1, names: ['MI-100'] },
        { kind: 'order', count: 1, names: ['ORD-5001'] },
        { kind: 'daily-bom', count: 2, names: ['ORD-5002', 'ORD-5003'] },
      ],
    },
  },
};

const ForbiddenResponse = {
  description: 'Not a System Admin, Management or Factory Manager user',
  schema: { properties: { title: { type: 'string', example: 'Forbidden' } } },
};

/**
 * Manufacturing instructions («روش تولید», ADR 0011): the recipe of a
 * product — its MI code, standard length and composition — which standard
 * BOMs weigh and daily BOMs are measured against.
 */
@ApiTags('Manufacturing Instructions')
@ApiBearerAuth()
@Controller('manufacturing-instructions')
export class ManufacturingInstructionController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly userRoleProvider: UserRoleProvider,
  ) {}

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...PRODUCTION_ROLES)
  @ApiOperation({
    summary:
      "List the manufacturing instructions — every one, or one product's — by MI code",
  })
  @ApiQuery({
    name: 'productId',
    required: false,
    description: "Only this product's manufacturing instructions",
  })
  @ApiOkResponse({
    schema: {
      properties: {
        items: { type: 'array', items: ManufacturingInstructionSchema },
      },
    },
  })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse({ description: 'Not a production role' })
  async list(
    @Query('productId', new ParseUUIDPipe({ optional: true }))
    productId?: string,
  ): Promise<ManufacturingInstructionList> {
    return this.queryBus.execute(
      new ListManufacturingInstructionsQuery(productId),
    );
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...PRODUCTION_ROLES)
  @ApiOperation({ summary: 'Get one manufacturing instruction' })
  @ApiOkResponse({ schema: ManufacturingInstructionSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse({ description: 'Not a production role' })
  @ApiNotFoundResponse({ schema: EntityNotFoundSchema })
  async get(
    @Param('id') id: string,
  ): Promise<ManufacturingInstructionReadModel> {
    return this.queryBus.execute(
      new GetManufacturingInstructionQuery(Identity.fromString(id)),
    );
  }

  @Get(':id/dependents')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.Management, Role.FactoryManager)
  @ApiOperation({
    summary:
      'What uses a manufacturing instruction — its standard BOMs, orders and daily BOMs, as a correction of it would touch them; empty when nothing does',
  })
  @ApiOkResponse({ schema: ManufacturingInstructionDependentsSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: EntityNotFoundSchema })
  async dependents(
    @Param('id') id: string,
  ): Promise<ManufacturingInstructionDependents> {
    return this.queryBus.execute(
      new GetManufacturingInstructionDependentsQuery(Identity.fromString(id)),
    );
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.Management, Role.FactoryManager)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a manufacturing instruction' })
  @ApiCreatedResponse({ schema: ManufacturingInstructionSchema })
  @ApiBadRequestResponse(MiProblemsResponse)
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiConflictResponse({ schema: MiCodeAlreadyExistsSchema })
  async register(
    @Body() body: RegisterManufacturingInstructionDto,
  ): Promise<ManufacturingInstructionReadModel> {
    return this.commandBus.execute(
      new RegisterManufacturingInstructionCommand(
        Identity.fromString(body.productId),
        MiCode.fromString(body.miCode),
        StandardLength.of(body.standardLength),
        body.components,
      ),
    );
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.Management, Role.FactoryManager)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Edit a manufacturing instruction — on one in use, a reorder is every writer's; anything else is the System Admin's correction, confirmed with applyToRelatedRecords",
  })
  @ApiOkResponse({ schema: ManufacturingInstructionSchema })
  @ApiBadRequestResponse(MiCorrectionProblemsResponse)
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: EntityNotFoundSchema })
  @ApiConflictResponse({
    description:
      'The MI code is another MI’s, or the MI is in use and the edit is not a correction granted',
    schema: { oneOf: [MiCodeAlreadyExistsSchema, RecordHasDependentsSchema] },
  })
  async update(
    @Param('id') id: string,
    @Body() body: UpdateManufacturingInstructionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ManufacturingInstructionReadModel> {
    // The caller's current role, never a token claim — as `RolesGuard` reads
    // it: only the System Admin is granted a correction (issues #110, #136,
    // #147).
    const editorRole = await this.userRoleProvider.getRole(user.id);
    return this.commandBus.execute(
      new EditManufacturingInstructionCommand(
        Identity.fromString(id),
        ApplyToRelatedRecords.askedBy(
          editorRole,
          body.applyToRelatedRecords === true,
        ),
        body.miCode === undefined ? undefined : MiCode.fromString(body.miCode),
        body.standardLength === undefined
          ? undefined
          : StandardLength.of(body.standardLength),
        body.productId === undefined
          ? undefined
          : Identity.fromString(body.productId),
        body.components,
        body.standardWeights,
      ),
    );
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.Management, Role.FactoryManager)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Delete a manufacturing instruction no standard BOM, order or daily BOM uses',
  })
  @ApiNoContentResponse({ description: 'Manufacturing instruction deleted' })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: EntityNotFoundSchema })
  @ApiConflictResponse({
    description: 'A standard BOM, order or daily BOM uses the MI',
    schema: RecordHasDependentsSchema,
  })
  async delete(@Param('id') id: string): Promise<void> {
    await this.commandBus.execute(
      new DeleteManufacturingInstructionCommand(Identity.fromString(id)),
    );
  }
}
