import {
  Identity,
  PRODUCTION_ROLES,
  Role,
  UserRoleProvider,
} from '@framework/domain';
import {
  AuthenticatedUser,
  CurrentUser,
  EntityNotFoundSchema,
  JwtAuthGuard,
  JwtUnauthorizedSchema,
  RecordHasDependentsSchema,
  Roles,
  RolesGuard,
  ValidationErrorSchema,
} from '@framework/infrastructure';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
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
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AddProductAttributeValueCommand } from '@products/application/commands/add-product-attribute-value/add-product-attribute-value.command';
import { DeleteProductAttributeCommand } from '@products/application/commands/delete-product-attribute/delete-product-attribute.command';
import { RegisterProductAttributeCommand } from '@products/application/commands/register-product-attribute/register-product-attribute.command';
import { RemoveProductAttributeValueCommand } from '@products/application/commands/remove-product-attribute-value/remove-product-attribute-value.command';
import { RenameProductAttributeCommand } from '@products/application/commands/rename-product-attribute/rename-product-attribute.command';
import { RenameProductAttributeValueCommand } from '@products/application/commands/rename-product-attribute-value/rename-product-attribute-value.command';
import { ListProductAttributesQuery } from '@products/application/queries/list-product-attributes/list-product-attributes.query';
import { ProductAttributeListReadModel } from '@products/application/queries/list-product-attributes/product-attribute.read-model';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

import {
  ProductAttributeNameTakenSchema,
  ProductAttributeNotFoundSchema,
  ProductAttributeValueNameTakenSchema,
  ProductClassificationChangeUnconfirmedSchema,
  ProductFullNamesClashSchema,
} from '../classification.problems';
import { ProductTreeParentFullSchema } from '../product-tree.problems';
import { AddProductAttributeValueDto } from './dto/add-product-attribute-value.dto';
import { RegisterProductAttributeDto } from './dto/register-product-attribute.dto';
import { RenameProductAttributeDto } from './dto/rename-product-attribute.dto';
import { RenameProductAttributeValueDto } from './dto/rename-product-attribute-value.dto';

const ID = '550e8400-e29b-41d4-a716-446655440000';

const CreatedSchema = {
  properties: { id: { type: 'string', example: ID } },
};

const ForbiddenResponse = {
  description: 'Not a System Admin or Factory Manager user',
  schema: { properties: { title: { type: 'string', example: 'Forbidden' } } },
};

// What products are classified by is theirs to set up (issue #149).
const WRITERS = [Role.SystemAdmin, Role.FactoryManager];

const ProductAttributeSchema = {
  properties: {
    id: { type: 'string', example: ID },
    name: { type: 'string', example: 'جنس هادی' },
    values: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'name'],
        properties: {
          id: { type: 'string', example: ID },
          name: { type: 'string', example: 'مس' },
        },
      },
    },
  },
};

/** What products are told apart by, shared by every family (issue #149). */
@ApiTags('product-attributes')
@ApiBearerAuth()
@Controller('product-attributes')
export class ProductAttributeController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly userRoleProvider: UserRoleProvider,
  ) {}

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...PRODUCTION_ROLES)
  @ApiOperation({ summary: 'List every product attribute with its values' })
  @ApiOkResponse({ schema: { type: 'array', items: ProductAttributeSchema } })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse({ description: 'Not a production role' })
  list(): Promise<ProductAttributeListReadModel[]> {
    return this.queryBus.execute(new ListProductAttributesQuery());
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a product attribute' })
  @ApiCreatedResponse({ schema: CreatedSchema })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiConflictResponse({ schema: ProductAttributeNameTakenSchema })
  async register(
    @Body() body: RegisterProductAttributeDto,
  ): Promise<{ id: string }> {
    const id = await this.commandBus.execute<
      RegisterProductAttributeCommand,
      string
    >(new RegisterProductAttributeCommand(TreeNodeName.fromString(body.name)));
    return { id };
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Rename a product attribute; no product name holds it',
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: ProductAttributeNotFoundSchema })
  @ApiConflictResponse({ schema: ProductAttributeNameTakenSchema })
  async rename(
    @Param('id') id: string,
    @Body() body: RenameProductAttributeDto,
  ): Promise<void> {
    await this.commandBus.execute(
      new RenameProductAttributeCommand(
        Identity.fromString(id),
        TreeNodeName.fromString(body.name),
      ),
    );
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a product attribute no family uses, with its values',
  })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: ProductAttributeNotFoundSchema })
  @ApiConflictResponse({ schema: RecordHasDependentsSchema })
  async delete(@Param('id') id: string): Promise<void> {
    await this.commandBus.execute(
      new DeleteProductAttributeCommand(Identity.fromString(id)),
    );
  }

  @Post(':id/values')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add a value to a product attribute' })
  @ApiCreatedResponse({ schema: CreatedSchema })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: ProductAttributeNotFoundSchema })
  @ApiConflictResponse({ schema: ProductAttributeValueNameTakenSchema })
  async addValue(
    @Param('id') id: string,
    @Body() body: AddProductAttributeValueDto,
  ): Promise<{ id: string }> {
    const valueId = await this.commandBus.execute<
      AddProductAttributeValueCommand,
      string
    >(
      new AddProductAttributeValueCommand(
        Identity.fromString(id),
        TreeNodeName.fromString(body.name),
      ),
    );
    return { id: valueId };
  }

  @Patch(':id/values/:valueId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Rename a value, in every folder and automatic product name holding it',
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({
    schema: { oneOf: [ProductAttributeNotFoundSchema, EntityNotFoundSchema] },
  })
  @ApiConflictResponse({
    schema: {
      oneOf: [
        RecordHasDependentsSchema,
        ProductFullNamesClashSchema,
        ProductAttributeValueNameTakenSchema,
        ProductTreeParentFullSchema,
        ProductClassificationChangeUnconfirmedSchema,
      ],
    },
  })
  async renameValue(
    @Param('id') id: string,
    @Param('valueId') valueId: string,
    @Body() body: RenameProductAttributeValueDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new RenameProductAttributeValueCommand(
        Identity.fromString(id),
        Identity.fromString(valueId),
        TreeNodeName.fromString(body.name),
        await this.userRoleProvider.getRole(user.id),
        body.confirmed === true,
      ),
    );
  }

  @Delete(':id/values/:valueId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove a value no product has, from every family allowing it too',
  })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({
    schema: { oneOf: [ProductAttributeNotFoundSchema, EntityNotFoundSchema] },
  })
  @ApiConflictResponse({ schema: RecordHasDependentsSchema })
  async removeValue(
    @Param('id') id: string,
    @Param('valueId') valueId: string,
  ): Promise<void> {
    await this.commandBus.execute(
      new RemoveProductAttributeValueCommand(
        Identity.fromString(id),
        Identity.fromString(valueId),
      ),
    );
  }
}
