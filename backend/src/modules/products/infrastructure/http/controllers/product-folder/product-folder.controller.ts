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
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { EditProductFolderCommand } from '@products/application/commands/edit-product-folder/edit-product-folder.command';
import { ListProductFoldersQuery } from '@products/application/queries/list-product-folders/list-product-folders.query';
import { ProductFolderReadModel } from '@products/application/queries/list-product-folders/product-folder.read-model';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

import {
  ProductFolderNotFoundSchema,
  ProductTreeCodeTakenSchema,
} from '../product-tree.problems';
import { ProductFolderSchema } from './dto/product-folder.schemas';
import { UpdateProductFolderDto } from './dto/update-product-folder.dto';

const ForbiddenResponse = {
  description: 'Not a System Admin user',
  schema: { properties: { title: { type: 'string', example: 'Forbidden' } } },
};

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

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Re-code a folder; every product below takes its new full code. Folders are made, named, moved and removed with the products below them',
  })
  @ApiNoContentResponse({ description: 'Folder updated' })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse(ForbiddenResponse)
  @ApiNotFoundResponse({ schema: ProductFolderNotFoundSchema })
  @ApiConflictResponse({
    description: 'A sibling has the code, or a product below is in use',
    schema: { oneOf: [ProductTreeCodeTakenSchema, RecordHasDependentsSchema] },
  })
  async update(
    @Param('id') id: string,
    @Body() body: UpdateProductFolderDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.commandBus.execute(
      new EditProductFolderCommand(
        Identity.fromString(id),
        TreeNodeCode.fromString(body.code),
        await this.applyToRelatedRecords.askedBy(
          user,
          body.applyToRelatedRecords,
        ),
      ),
    );
  }
}
