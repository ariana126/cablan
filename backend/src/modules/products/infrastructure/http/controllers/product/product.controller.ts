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
} from '../product-tree.problems';
import { RegisterProductDto } from './dto/register-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

const ProductCompositionSchema = {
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
          },
        },
      },
    },
  },
} as const;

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
    code: { type: 'string', nullable: true, example: '7' },
    folderId: {
      type: 'string',
      nullable: true,
      example: '550e8400-e29b-41d4-a716-446655440003',
    },
    fullName: { type: 'string', example: 'شبکه UTP مس 0.42 LEGRAND' },
    fullCode: { type: 'string', nullable: true, example: '02/003/4/001/7' },
    components: ProductCompositionSchema,
  },
} as const;

// A component/material name given in the request must already be registered
// as a `Component`/`Material`: `ProductCompositionFactory` only
// ever resolves an existing master row by exact name, it never creates one
// on this product's behalf. See src/modules/products/CLAUDE.md.
const ComponentNotRegisteredResponse = {
  schema: domainErrorSchema(
    'component-not-registered',
    'Component Not Registered',
    400,
    'No component named "Bolt" is registered',
    { componentName: { type: 'string', example: 'Bolt' } },
  ),
};

const MaterialNotRegisteredResponse = {
  schema: domainErrorSchema(
    'material-not-registered',
    'Material Not Registered',
    400,
    'No material named "Steel Rod" is registered',
    { materialName: { type: 'string', example: 'Steel Rod' } },
  ),
};

// Editing a product: a composition entry's `id` must belong to this
// product's *current* composition (see
// `ProductCompositionFactory.reconcileComponentLines`); otherwise the edit
// is rejected outright rather than silently registering it as new.
// Issue #136: the System Admin's correction of a product's composition in use.
const ProductCompositionDuplicateEntryResponse = {
  schema: domainErrorSchema(
    'product-composition-duplicate-entry',
    'Product Composition Duplicate Entry',
    400,
    'Material مس would be in component مغزی twice',
    {
      componentName: { type: 'string', example: 'مغزی' },
      materialName: { type: 'string', example: 'مس' },
    },
  ),
};

const ProductCompositionEntryClaimedTwiceResponse = {
  schema: domainErrorSchema(
    'product-composition-entry-claimed-twice',
    'Product Composition Entry Claimed Twice',
    400,
    'Material 550e8400-e29b-41d4-a716-446655440002 of a component is kept or replaced by more than one entry',
    {
      entryId: {
        type: 'string',
        example: '550e8400-e29b-41d4-a716-446655440002',
      },
    },
  ),
};

// Raised by `manufacturing-instructions` while the correction is carried
// into the product's standard BOMs, so it answers this route.
const StandardWeightRequiredResponse = {
  schema: domainErrorSchema(
    'standard-weight-required',
    'Standard Weight Required',
    400,
    'Standard weights are required: standard BOM MI-200 has no standard weight for material قلع of component مغزی',
    {
      missing: {
        type: 'array',
        example: [
          { miCode: 'MI-200', componentName: 'مغزی', materialName: 'قلع' },
        ],
      },
      unknownStandardBomIds: {
        type: 'array',
        example: ['550e8400-e29b-41d4-a716-446655440010'],
      },
    },
  ),
};

const ProductCompositionEntryNotFoundResponse = {
  schema: domainErrorSchema(
    'product-composition-entry-not-found',
    'Product Composition Entry Not Found',
    400,
    "No component with id 550e8400-e29b-41d4-a716-446655440001 exists in this product's current composition",
    {
      entryId: {
        type: 'string',
        example: '550e8400-e29b-41d4-a716-446655440001',
      },
    },
  ),
};

const RecordHasDependentsResponse = {
  description: 'A standard BOM references the product',
  schema: RecordHasDependentsSchema,
};

// The product tree's conflicts of a product's place, and a refused edit of
// one in use, are all 409s: one response, every problem it may be.
const ProductPlacementConflictResponse = {
  description:
    'The name or code is taken beside it, its full name elsewhere, the folder is a product — or the product is in use',
  schema: {
    oneOf: [
      ProductTreeNameTakenSchema,
      ProductTreeCodeTakenSchema,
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
      'Register a new product, resolving every listed component and material to a row already registered in components/materials',
  })
  @ApiCreatedResponse({
    description: 'Product registered successfully',
    schema: ProductSchema,
  })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiBadRequestResponse(ComponentNotRegisteredResponse)
  @ApiBadRequestResponse(MaterialNotRegisteredResponse)
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: ProductFolderNotFoundSchema })
  @ApiConflictResponse({
    schema: {
      oneOf: [
        ProductTreeNameTakenSchema,
        ProductTreeCodeTakenSchema,
        ProductFullNameTakenSchema,
        ProductCannotHaveChildrenSchema,
      ],
    },
  })
  async register(@Body() body: RegisterProductDto): Promise<ProductReadModel> {
    return this.commandBus.execute(
      new RegisterProductCommand(
        ProductName.fromString(body.name),
        TreeNodeCode.fromString(body.code),
        body.folderId === undefined || body.folderId === null
          ? null
          : Identity.fromString(body.folderId),
        body.components,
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
      "Edit an existing product's name, code, folder (a move, the System Admin's alone) and/or composition, replacing its components wholesale",
  })
  @ApiNoContentResponse({ description: 'Product updated successfully' })
  // One 400 response, every problem it may be: stacked decorators of one
  // status keep only one of them in the generated spec.
  @ApiBadRequestResponse({
    description:
      'The body is malformed, or its composition is: an unregistered name, an entry not of this product, and — issue #136 — a duplicate entry, a current line claimed twice, or a standard weight missing',
    schema: {
      oneOf: [
        ValidationErrorSchema,
        ProductCompositionEntryNotFoundResponse.schema,
        ComponentNotRegisteredResponse.schema,
        MaterialNotRegisteredResponse.schema,
        ProductCompositionDuplicateEntryResponse.schema,
        ProductCompositionEntryClaimedTwiceResponse.schema,
        StandardWeightRequiredResponse.schema,
      ],
    },
  })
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
        body.components,
        ApplyToRelatedRecords.askedBy(
          editorRole,
          body.applyToRelatedRecords === true,
        ),
        TreeNodeCode.fromString(body.code),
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
