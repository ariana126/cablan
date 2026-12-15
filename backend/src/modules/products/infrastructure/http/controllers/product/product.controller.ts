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
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

import {
  ProductCannotHaveChildrenSchema,
  ProductFolderNotFoundSchema,
  ProductFullNameTakenSchema,
  ProductTreeCodeTakenSchema,
  ProductTreeNameTakenSchema,
  ProductTreeParentFullSchema,
} from '../product-tree.problems';
import { RegisterProductDto } from './dto/register-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

// `name` and `code` are the product's own segment of the product tree;
// `fullName`/`fullCode` its whole path. `code`/`fullCode` are null only for
// a product stored before the tree and not yet carried over (test stack).
// Issue #141: `naming` says how `fullName` is made — by path (`name` may
// then be empty) or by hand (`fullName` is `name`).
const ProductSchema = {
  properties: {
    id: {
      type: 'string',
      example: '550e8400-e29b-41d4-a716-446655440000',
    },
    name: { type: 'string', example: 'LEGRAND' },
    naming: {
      type: 'string',
      enum: ['path', 'manual'] as string[],
      example: 'path',
    },
    code: { type: 'string', nullable: true, example: '07' },
    folderId: {
      type: 'string',
      nullable: true,
      example: '550e8400-e29b-41d4-a716-446655440003',
    },
    fullName: { type: 'string', example: 'شبکه UTP مس 0.42 LEGRAND' },
    fullCode: { type: 'string', nullable: true, example: '02/03/04/01/07' },
  },
} as const;

const RecordHasDependentsResponse = {
  description: 'An MI references the product',
  schema: RecordHasDependentsSchema,
};

// The product tree's conflicts of a product's place, and a refused edit of
// one in use, are all 409s: one response, every problem it may be.
const ProductPlacementConflictResponse = {
  description:
    'The name or code is taken beside it, its full name elsewhere, the folder it moves to is a product or has no code left — or the product is in use',
  schema: {
    oneOf: [
      ProductTreeNameTakenSchema,
      ProductTreeCodeTakenSchema,
      ProductTreeParentFullSchema,
      ProductFullNameTakenSchema,
      ProductCannotHaveChildrenSchema,
      RecordHasDependentsSchema,
    ],
  },
};

const ForbiddenResponse = {
  description: 'Not a System Admin, Management or Factory Manager user',
  schema: { properties: { title: { type: 'string', example: 'Forbidden' } } },
};

// Issue #137: a `folderId` other than the product's own is a move, which
// only the System Admin may make.
const MoveForbiddenResponse = {
  description:
    'Not a System Admin, Management or Factory Manager user — or not the System Admin, moving it to another folder',
  schema: ForbiddenResponse.schema,
};

@ApiTags('Products')
@ApiBearerAuth()
@Controller('products')
export class ProductController {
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
      "Register a new product in the product tree, coded with the smallest free code there — its composition is its MIs'",
  })
  @ApiCreatedResponse({
    description: 'Product registered successfully',
    schema: ProductSchema,
  })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: ProductFolderNotFoundSchema })
  @ApiConflictResponse({
    schema: {
      oneOf: [
        ProductTreeNameTakenSchema,
        ProductTreeParentFullSchema,
        ProductFullNameTakenSchema,
        ProductCannotHaveChildrenSchema,
      ],
    },
  })
  async register(@Body() body: RegisterProductDto): Promise<ProductReadModel> {
    return this.commandBus.execute(
      new RegisterProductCommand(
        ProductName.fromString(body.name),
        body.folderId === undefined || body.folderId === null
          ? null
          : Identity.fromString(body.folderId),
        // Issue #141: an older client sends none — named by path, as before.
        body.naming === undefined
          ? ProductNaming.path()
          : ProductNaming.fromString(body.naming),
      ),
    );
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.Management, Role.FactoryManager)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      "Edit an existing product's name, naming, code and/or folder (a move, the System Admin's alone, its destination giving it its code)",
  })
  @ApiNoContentResponse({ description: 'Product updated successfully' })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(MoveForbiddenResponse)
  @ApiNotFoundResponse({
    schema: { oneOf: [EntityNotFoundSchema, ProductFolderNotFoundSchema] },
  })
  @ApiConflictResponse(ProductPlacementConflictResponse)
  async update(
    @Param('id') id: string,
    @Body() body: UpdateProductDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    // The caller's current role, never a token claim — as `RolesGuard` reads
    // it — looked up once: only the System Admin is granted a correction
    // (issue #110) and moves a product (issue #137).
    const editorRole = await this.userRoleProvider.getRole(user.id);
    await this.commandBus.execute(
      new EditProductCommand(
        Identity.fromString(id),
        editorRole,
        body.name === undefined ? undefined : ProductName.fromString(body.name),
        ApplyToRelatedRecords.askedBy(
          editorRole,
          body.applyToRelatedRecords === true,
        ),
        body.code === undefined
          ? undefined
          : TreeNodeCode.fromString(body.code),
        ProductController.folderOf(body.folderId),
        body.naming === undefined
          ? undefined
          : ProductNaming.fromString(body.naming),
      ),
    );
  }

  /** Absent leaves the product where it is; `null` is the root. */
  private static folderOf(
    folderId: string | null | undefined,
  ): Identity | null | undefined {
    if (folderId === undefined) {
      return undefined;
    }
    return folderId === null ? null : Identity.fromString(folderId);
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
