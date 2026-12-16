import { Role } from '@framework/domain';
import {
  JwtAuthGuard,
  JwtUnauthorizedSchema,
  Roles,
  RolesGuard,
  ValidationErrorSchema,
} from '@framework/infrastructure';
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { RegisterTemporaryProductCommand } from '@products/application/commands/register-temporary-product/register-temporary-product.command';
import { ProductReadModel } from '@products/application/queries/list-products/product.read-model';
import { TemporaryProductName } from '@products/domain/value/temporary-product-name.vo';

import { ProductSchema } from '../product/product.schema';
import {
  ProductFullNameTakenSchema,
  TemporaryProductRegistrationDisabledSchema,
} from '../product-tree.problems';
import { RegisterTemporaryProductDto } from './dto/register-temporary-product.dto';

// A route of its own rather than a family left out of `POST /products`, where
// a forgotten one would make a temporary product (issue #152). Once
// registered it is a product like any other, read and edited as one.
@ApiTags('Temporary products')
@ApiBearerAuth()
@Controller('temporary-products')
export class TemporaryProductController {
  constructor(private readonly commandBus: CommandBus) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin, Role.Management, Role.FactoryManager)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Register a product by its full name alone, at the root with the next TMP-<n> code, while the System Admin allows it',
  })
  @ApiCreatedResponse({
    description: 'Product registered successfully',
    schema: ProductSchema,
  })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse({
    description: 'Not a System Admin, Management or Factory Manager user',
  })
  @ApiConflictResponse({
    schema: {
      oneOf: [
        TemporaryProductRegistrationDisabledSchema,
        ProductFullNameTakenSchema,
      ],
    },
  })
  async register(
    @Body() body: RegisterTemporaryProductDto,
  ): Promise<ProductReadModel> {
    return this.commandBus.execute(
      new RegisterTemporaryProductCommand(
        TemporaryProductName.fromString(body.name),
      ),
    );
  }
}
