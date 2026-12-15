import { Identity, PRODUCTION_ROLES, Role } from '@framework/domain';
import {
  ApplyToRelatedRecordsResolver,
  AuthenticatedUser,
  CurrentUser,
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
import { DeleteProductFolderCommand } from '@products/application/commands/delete-product-folder/delete-product-folder.command';
import { EditProductFolderCommand } from '@products/application/commands/edit-product-folder/edit-product-folder.command';
import { MoveProductFolderCommand } from '@products/application/commands/move-product-folder/move-product-folder.command';
import { RegisterProductFolderCommand } from '@products/application/commands/register-product-folder/register-product-folder.command';
import { GetProductFolderDeletionQuery } from '@products/application/queries/get-product-folder-deletion/get-product-folder-deletion.query';
import { ProductFolderDeletionReadModel } from '@products/application/queries/get-product-folder-deletion/product-folder-deletion.read-model';
import { ListProductFoldersQuery } from '@products/application/queries/list-product-folders/list-product-folders.query';
import { ProductFolderReadModel } from '@products/application/queries/list-product-folders/product-folder.read-model';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

import {
  ProductCannotHaveChildrenSchema,
  ProductFolderMoveIntoItselfSchema,
  ProductFolderNotFoundSchema,
  ProductFullNameTakenSchema,
  ProductTreeCodeTakenSchema,
  ProductTreeNameTakenSchema,
  ProductTreeParentFullSchema,
} from '../product-tree.problems';
import { CreateProductFolderDto } from './dto/create-product-folder.dto';
import { MoveProductFolderDto } from './dto/move-product-folder.dto';
import {
  ProductFolderCreatedSchema,
  ProductFolderDeletionSchema,
  ProductFolderSchema,
} from './dto/product-folder.schemas';
import { UpdateProductFolderDto } from './dto/update-product-folder.dto';

const ForbiddenResponse = {
  description: 'Not a System Admin user',
  schema: { properties: { title: { type: 'string', example: 'Forbidden' } } },
};

const NotFoundResponse = { schema: ProductFolderNotFoundSchema };

// Issue #137: the product tree's structure is the System Admin's alone.
const WRITERS = [Role.SystemAdmin];

const toParent = (id: string | null | undefined): Identity | null =>
  id === null || id === undefined ? null : Identity.fromString(id);

/** The folders of the product tree (design 2026-11-28-product-tree). */
@ApiTags('product-folders')
@ApiBearerAuth()
@Controller('product-folders')
export class ProductFolderController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    private readonly applyToRelatedRecords: ApplyToRelatedRecordsResolver,
  ) {}

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...PRODUCTION_ROLES)
  @ApiOperation({
    summary:
      'List every folder of the product tree, flat, ordered by full name',
  })
  @ApiOkResponse({ schema: { type: 'array', items: ProductFolderSchema } })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse({ description: 'Not a production role' })
  list(): Promise<ProductFolderReadModel[]> {
    return this.queryBus.execute(new ListProductFoldersQuery());
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Register a folder at the root or in another folder, coded with the smallest free code there',
  })
  @ApiCreatedResponse({ schema: ProductFolderCreatedSchema })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse(NotFoundResponse)
  @ApiConflictResponse({
    schema: {
      oneOf: [
        ProductTreeNameTakenSchema,
        ProductTreeParentFullSchema,
        ProductCannotHaveChildrenSchema,
      ],
    },
  })
  async register(
    @Body() body: CreateProductFolderDto,
  ): Promise<{ id: string }> {
    const id = await this.commandBus.execute<
      RegisterProductFolderCommand,
      string
    >(
      new RegisterProductFolderCommand(
        toParent(body.parentId),
        TreeNodeName.fromString(body.name),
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
      'Rename and/or re-code a folder; every product below takes its new full name and code',
  })
  @ApiNoContentResponse({ description: 'Folder updated' })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse(NotFoundResponse)
  @ApiConflictResponse({
    description:
      'A sibling or a product below clashes, or a product below is in use',
    schema: {
      oneOf: [
        ProductTreeNameTakenSchema,
        ProductTreeCodeTakenSchema,
        ProductFullNameTakenSchema,
        RecordHasDependentsSchema,
      ],
    },
  })
  async update(
    @Param('id') id: string,
    @Body() body: UpdateProductFolderDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new EditProductFolderCommand(
        Identity.fromString(id),
        TreeNodeName.fromString(body.name),
        body.code === undefined
          ? undefined
          : TreeNodeCode.fromString(body.code),
        await this.applyToRelatedRecords.askedBy(
          user,
          body.applyToRelatedRecords,
        ),
      ),
    );
  }

  @Post(':id/move')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Move a folder, with everything below it, into another folder or to the root, where it gets the smallest free code',
  })
  @ApiNoContentResponse({ description: 'Folder moved' })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse(NotFoundResponse)
  @ApiConflictResponse({
    schema: {
      oneOf: [
        ProductFolderMoveIntoItselfSchema,
        ProductCannotHaveChildrenSchema,
        ProductTreeNameTakenSchema,
        ProductTreeParentFullSchema,
        ProductFullNameTakenSchema,
        RecordHasDependentsSchema,
      ],
    },
  })
  async move(
    @Param('id') id: string,
    @Body() body: MoveProductFolderDto,
  ): Promise<void> {
    await this.commandBus.execute(
      new MoveProductFolderCommand(
        Identity.fromString(id),
        toParent(body.parentId),
      ),
    );
  }

  @Get(':id/deletion')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @ApiOperation({
    summary:
      'How many folders deleting this one would delete: itself and every folder below it',
  })
  @ApiOkResponse({ schema: ProductFolderDeletionSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse(NotFoundResponse)
  deletion(@Param('id') id: string): Promise<ProductFolderDeletionReadModel> {
    return this.queryBus.execute(
      new GetProductFolderDeletionQuery(Identity.fromString(id)),
    );
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...WRITERS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Delete a folder with every folder below it — refused while any product sits below',
  })
  @ApiNoContentResponse({ description: 'Folder and its subfolders deleted' })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse(NotFoundResponse)
  @ApiConflictResponse({
    description: 'A product sits below the folder',
    schema: RecordHasDependentsSchema,
  })
  async delete(@Param('id') id: string): Promise<void> {
    await this.commandBus.execute(
      new DeleteProductFolderCommand(Identity.fromString(id)),
    );
  }
}
