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
import { ClassifyProductCommand } from '@products/application/commands/classify-product/classify-product.command';
import { DeleteProductCommand } from '@products/application/commands/delete-product/delete-product.command';
import { EditProductCommand } from '@products/application/commands/edit-product/edit-product.command';
import { RegisterProductCommand } from '@products/application/commands/register-product/register-product.command';
import { ListProductsQuery } from '@products/application/queries/list-products/list-products.query';
import { ProductReadModel } from '@products/application/queries/list-products/product.read-model';
import { ProductName } from '@products/domain/value/product-name.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

import {
  ProductAttributeValueMissingSchema,
  ProductAttributeValueNotAllowedSchema,
  ProductFamilyNotFoundSchema,
} from '../classification.problems';
import {
  ProductAlreadyClassifiedSchema,
  ProductFullNameTakenSchema,
  ProductTreeCodeTakenSchema,
  ProductTreeParentFullSchema,
} from '../product-tree.problems';
import { ClassifyProductDto } from './dto/classify-product.dto';
import { RegisterProductDto } from './dto/register-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductSchema } from './product.schema';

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

  @Post(':id/classification')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.Management, Role.FactoryManager)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Give a product without a family one, in place — it keeps its id; its folder, its code and, unless typed, its name follow from the values',
  })
  @ApiOkResponse({
    description: 'Product classified successfully',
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
    schema: { oneOf: [EntityNotFoundSchema, ProductFamilyNotFoundSchema] },
  })
  @ApiConflictResponse({
    description:
      'The product already has a family, another has the full name, its folder is full — or the product is in use',
    schema: {
      oneOf: [
        ProductAlreadyClassifiedSchema,
        ProductFullNameTakenSchema,
        ProductTreeParentFullSchema,
        RecordHasDependentsSchema,
      ],
    },
  })
  async classify(
    @Param('id') id: string,
    @Body() body: ClassifyProductDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProductReadModel> {
    return this.commandBus.execute(
      new ClassifyProductCommand(
        Identity.fromString(id),
        Identity.fromString(body.familyId),
        body.values,
        body.naming,
        body.name === undefined ? undefined : ProductName.fromString(body.name),
        await this.applyToRelatedRecords.askedBy(
          user,
          body.applyToRelatedRecords,
        ),
      ),
    );
  }
}
