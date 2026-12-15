import { Identity, PRODUCTION_ROLES, Role } from '@framework/domain';
import {
  ApplyToRelatedRecordsResolver,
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
import { DeleteProductCommand } from '@products/application/commands/delete-product/delete-product.command';
import { EditProductCommand } from '@products/application/commands/edit-product/edit-product.command';
import { RegisterProductCommand } from '@products/application/commands/register-product/register-product.command';
import { ListProductsQuery } from '@products/application/queries/list-products/list-products.query';
import { ProductReadModel } from '@products/application/queries/list-products/product.read-model';
import { ProductName } from '@products/domain/value/product-name.vo';
import { PRODUCT_NAMINGS } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

import {
  ProductAttributeValueMissingSchema,
  ProductAttributeValueNotAllowedSchema,
  ProductFamilyNotFoundSchema,
} from '../classification.problems';
import {
  ProductFullNameTakenSchema,
  ProductTreeCodeTakenSchema,
  ProductTreeParentFullSchema,
} from '../product-tree.problems';
import { RegisterProductDto } from './dto/register-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

// `code`/`fullCode` are null only for a product stored before the product tree
// and not yet carried over (test stack); `familyId`/`familyName` for one
// carried over from before families (issue #149).
const ProductSchema = {
  properties: {
    id: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440000',
    },
    name: {
      type: 'string',
      description: 'Empty when named automatically, else the full name',
      example: '',
    },
    naming: {
      type: 'string',
      enum: [...PRODUCT_NAMINGS],
      example: 'automatic',
    },
    code: { type: 'string', nullable: true, example: '07' },
    folderId: {
      type: 'string',
      nullable: true,
      example: '550e8400-e29b-41d4-a716-446655440003',
    },
    fullName: { type: 'string', example: 'کابل شبکه مس 0.52' },
    fullCode: { type: 'string', nullable: true, example: '01/01/02/01' },
    familyId: {
      type: 'string',
      nullable: true,
      example: '550e8400-e29b-41d4-a716-446655440004',
    },
    familyName: { type: 'string', nullable: true, example: 'کابل شبکه' },
    attributes: {
      type: 'array',
      description: 'Its values, in the order the product tree branches by',
      items: {
        type: 'object',
        required: ['attributeId', 'attributeName', 'valueId', 'valueName'],
        properties: {
          attributeId: {
            type: 'string',
            example: '550e8400-e29b-41d4-a716-446655440001',
          },
          attributeName: { type: 'string', example: 'جنس هادی' },
          valueId: {
            type: 'string',
            example: '550e8400-e29b-41d4-a716-446655440002',
          },
          valueName: { type: 'string', example: 'مس' },
        },
      },
    },
  },
};

const RecordHasDependentsResponse = {
  description: 'An MI references the product',
  schema: RecordHasDependentsSchema,
};

const ForbiddenResponse = {
  description: 'Not a System Admin, Management or Factory Manager user',
  schema: { properties: { title: { type: 'string', example: 'Forbidden' } } },
};

@ApiTags('Products')
@ApiBearerAuth()
@Controller('products')
export class ProductController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly applyToRelatedRecords: ApplyToRelatedRecordsResolver,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.Management, Role.FactoryManager)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      "Register a new product of a family, by a value for each of the family's attributes — its folders, its code and, unless typed, its name follow from them",
  })
  @ApiCreatedResponse({
    description: 'Product registered successfully',
    schema: ProductSchema,
  })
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
    schema: { oneOf: [ProductFamilyNotFoundSchema, EntityNotFoundSchema] },
  })
  @ApiConflictResponse({
    schema: {
      oneOf: [ProductFullNameTakenSchema, ProductTreeParentFullSchema],
    },
  })
  async register(@Body() body: RegisterProductDto): Promise<ProductReadModel> {
    return this.commandBus.execute(
      new RegisterProductCommand(
        Identity.fromString(body.familyId),
        body.values,
        body.naming,
        body.name === undefined ? undefined : ProductName.fromString(body.name),
      ),
    );
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.Management, Role.FactoryManager)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      "Edit a product's naming, its name when named manually, and/or its code",
  })
  @ApiNoContentResponse({ description: 'Product updated successfully' })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: EntityNotFoundSchema })
  @ApiConflictResponse({
    description:
      'Another product has the full name, a sibling the code — or the product is in use',
    schema: {
      oneOf: [
        ProductTreeCodeTakenSchema,
        ProductFullNameTakenSchema,
        RecordHasDependentsSchema,
      ],
    },
  })
  async update(
    @Param('id') id: string,
    @Body() body: UpdateProductDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new EditProductCommand(
        Identity.fromString(id),
        {
          name:
            body.name === undefined
              ? undefined
              : ProductName.fromString(body.name),
          naming: body.naming,
          code:
            body.code === undefined
              ? undefined
              : TreeNodeCode.fromString(body.code),
        },
        await this.applyToRelatedRecords.askedBy(
          user,
          body.applyToRelatedRecords,
        ),
      ),
    );
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.Management, Role.FactoryManager)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a product' })
  @ApiNoContentResponse({ description: 'Product deleted successfully' })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: EntityNotFoundSchema })
  @ApiConflictResponse(RecordHasDependentsResponse)
  async delete(@Param('id') id: string): Promise<void> {
    await this.commandBus.execute(
      new DeleteProductCommand(Identity.fromString(id)),
    );
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...PRODUCTION_ROLES)
  @ApiForbiddenResponse({ description: 'Not a production role' })
  @ApiOperation({ summary: 'List every registered product' })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiOkResponse({
    schema: { type: 'array', items: ProductSchema },
  })
  async list(): Promise<ProductReadModel[]> {
    return this.queryBus.execute(new ListProductsQuery());
  }
}
