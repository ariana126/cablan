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
  Put,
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
import { AddProductFamilyAttributeCommand } from '@products/application/commands/add-product-family-attribute/add-product-family-attribute.command';
import { DeleteProductFamilyCommand } from '@products/application/commands/delete-product-family/delete-product-family.command';
import { EditProductFamilyCommand } from '@products/application/commands/edit-product-family/edit-product-family.command';
import { RegisterProductFamilyCommand } from '@products/application/commands/register-product-family/register-product-family.command';
import { RemoveProductFamilyAttributeCommand } from '@products/application/commands/remove-product-family-attribute/remove-product-family-attribute.command';
import { SetAllowedValuesCommand } from '@products/application/commands/set-allowed-values/set-allowed-values.command';
import { ListProductFamiliesQuery } from '@products/application/queries/list-product-families/list-product-families.query';
import { ProductFamilyReadModel } from '@products/application/queries/list-product-families/product-family.read-model';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

import {
  ProductAttributeNotFoundSchema,
  ProductAttributeValueMissingSchema,
  ProductAttributeValueNotAllowedSchema,
  ProductClassificationChangeUnconfirmedSchema,
  ProductFamilyAttributeValuesMissingSchema,
  ProductFamilyNameTakenSchema,
  ProductFamilyNotFoundSchema,
  ProductFamilyStructureIncompleteSchema,
  ProductFamilyStructureTooLargeSchema,
  ProductFullNamesClashSchema,
} from '../classification.problems';
import { ProductTreeParentFullSchema } from '../product-tree.problems';
import { AddProductFamilyAttributeDto } from './dto/add-product-family-attribute.dto';
import { RegisterProductFamilyDto } from './dto/register-product-family.dto';
import { SetAllowedValuesDto } from './dto/set-allowed-values.dto';
import { UpdateProductFamilyDto } from './dto/update-product-family.dto';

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

const IDS = { type: 'array', items: { type: 'string' }, example: [ID] };

const ProductFamilySchema = {
  properties: {
    id: { type: 'string', example: ID },
    name: { type: 'string', example: 'کابل شبکه' },
    productCount: { type: 'number', example: 12 },
    attributes: {
      type: 'array',
      description: 'In the order the product tree branches by',
      items: {
        type: 'object',
        required: ['id', 'name'],
        properties: {
          id: { type: 'string', example: ID },
          name: { type: 'string', example: 'جنس هادی' },
        },
      },
    },
    nameOrder: {
      ...IDS,
      description:
        "The same attributes' ids, in the order automatic names list their values",
    },
    allowedValues: {
      type: 'array',
      items: {
        type: 'object',
        required: ['attributeId', 'branch', 'values'],
        properties: {
          attributeId: { type: 'string', example: ID },
          branch: {
            ...IDS,
            nullable: true,
            description:
              'A value id for each attribute before this one, in tree order; null for the list of all branches without their own',
          },
          values: {
            type: 'array',
            items: {
              type: 'object',
              required: ['valueId', 'name', 'showInName'],
              properties: {
                valueId: { type: 'string', example: ID },
                name: { type: 'string', example: 'مس' },
                showInName: { type: 'boolean', example: true },
              },
            },
          },
        },
      },
    },
  },
};

const toIdentities = (ids: readonly string[]): Identity[] =>
  ids.map((id) => Identity.fromString(id));

/** The product families: which attributes a product has, and their allowed values (issue #149). */
@ApiTags('product-families')
@ApiBearerAuth()
@Controller('product-families')
export class ProductFamilyController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly userRoleProvider: UserRoleProvider,
  ) {}

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...PRODUCTION_ROLES)
  @ApiOperation({
    summary: 'List every product family with its attributes and allowed values',
  })
  @ApiOkResponse({ schema: { type: 'array', items: ProductFamilySchema } })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse({ description: 'Not a production role' })
  list(): Promise<ProductFamilyReadModel[]> {
    return this.queryBus.execute(new ListProductFamiliesQuery());
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Register a product family, with no value allowed yet',
  })
  @ApiCreatedResponse({ schema: CreatedSchema })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: ProductAttributeNotFoundSchema })
  @ApiConflictResponse({ schema: ProductFamilyNameTakenSchema })
  async register(
    @Body() body: RegisterProductFamilyDto,
  ): Promise<{ id: string }> {
    const id = await this.commandBus.execute<
      RegisterProductFamilyCommand,
      string
    >(
      new RegisterProductFamilyCommand(
        TreeNodeName.fromString(body.name),
        toIdentities(body.attributeIds),
        body.nameOrder && toIdentities(body.nameOrder),
      ),
    );
    return { id };
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Rename a family and/or reorder its attributes, in the product tree or in automatic names',
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: ProductFamilyNotFoundSchema })
  @ApiConflictResponse({
    schema: {
      oneOf: [
        ProductFamilyStructureIncompleteSchema,
        ProductFamilyStructureTooLargeSchema,
        RecordHasDependentsSchema,
        ProductFullNamesClashSchema,
        ProductFamilyNameTakenSchema,
        ProductTreeParentFullSchema,
        ProductClassificationChangeUnconfirmedSchema,
      ],
    },
  })
  async update(
    @Param('id') id: string,
    @Body() body: UpdateProductFamilyDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new EditProductFamilyCommand(
        Identity.fromString(id),
        {
          name:
            body.name === undefined
              ? undefined
              : TreeNodeName.fromString(body.name),
          treeOrder: body.treeOrder && toIdentities(body.treeOrder),
          nameOrder: body.nameOrder && toIdentities(body.nameOrder),
        },
        await this.userRoleProvider.getRole(user.id),
        body.confirmed === true,
      ),
    );
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a product family without products' })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: ProductFamilyNotFoundSchema })
  @ApiConflictResponse({ schema: RecordHasDependentsSchema })
  async delete(@Param('id') id: string): Promise<void> {
    await this.commandBus.execute(
      new DeleteProductFamilyCommand(Identity.fromString(id)),
    );
  }

  @Put(':id/allowed-values')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Replace the values allowed for an attribute, in one branch or in all',
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({
    schema: {
      oneOf: [
        ValidationErrorSchema,
        ProductAttributeValueMissingSchema,
        ProductAttributeValueNotAllowedSchema,
      ],
    },
  })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({
    schema: {
      oneOf: [
        ProductFamilyNotFoundSchema,
        ProductAttributeNotFoundSchema,
        EntityNotFoundSchema,
      ],
    },
  })
  @ApiConflictResponse({
    schema: {
      oneOf: [
        RecordHasDependentsSchema,
        ProductFullNamesClashSchema,
        ProductTreeParentFullSchema,
        ProductClassificationChangeUnconfirmedSchema,
      ],
    },
  })
  async setAllowedValues(
    @Param('id') id: string,
    @Body() body: SetAllowedValuesDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new SetAllowedValuesCommand(
        Identity.fromString(id),
        Identity.fromString(body.attributeId),
        body.branch && toIdentities(body.branch),
        body.values,
        await this.userRoleProvider.getRole(user.id),
        body.confirmed === true,
      ),
    );
  }

  @Post(':id/attributes')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Add an attribute to a family, with a value for each of its products',
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({
    schema: {
      oneOf: [ValidationErrorSchema, ProductAttributeValueNotAllowedSchema],
    },
  })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({
    schema: {
      oneOf: [
        ProductFamilyNotFoundSchema,
        ProductAttributeNotFoundSchema,
        EntityNotFoundSchema,
      ],
    },
  })
  @ApiConflictResponse({
    schema: {
      oneOf: [
        ProductFamilyAttributeValuesMissingSchema,
        RecordHasDependentsSchema,
        ProductFullNamesClashSchema,
        ProductTreeParentFullSchema,
        ProductClassificationChangeUnconfirmedSchema,
      ],
    },
  })
  async addAttribute(
    @Param('id') id: string,
    @Body() body: AddProductFamilyAttributeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new AddProductFamilyAttributeCommand(
        Identity.fromString(id),
        Identity.fromString(body.attributeId),
        body.position,
        body.values,
        body.productValues.map(({ productId, valueId }) => ({
          productId: Identity.fromString(productId),
          valueId: Identity.fromString(valueId),
        })),
        await this.userRoleProvider.getRole(user.id),
        body.confirmed === true,
      ),
    );
  }

  @Delete(':id/attributes/:attributeId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove an attribute from a family without products',
  })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({
    schema: {
      oneOf: [ProductFamilyNotFoundSchema, ProductAttributeNotFoundSchema],
    },
  })
  @ApiConflictResponse({ schema: RecordHasDependentsSchema })
  async removeAttribute(
    @Param('id') id: string,
    @Param('attributeId') attributeId: string,
  ): Promise<void> {
    await this.commandBus.execute(
      new RemoveProductFamilyAttributeCommand(
        Identity.fromString(id),
        Identity.fromString(attributeId),
      ),
    );
  }
}
