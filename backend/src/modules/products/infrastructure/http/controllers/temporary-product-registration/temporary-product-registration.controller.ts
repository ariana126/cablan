import { PRODUCTION_ROLES, Role } from '@framework/domain';
import {
  JwtAuthGuard,
  JwtUnauthorizedSchema,
  Roles,
  RolesGuard,
  ValidationErrorSchema,
} from '@framework/infrastructure';
import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SetTemporaryProductRegistrationCommand } from '@products/application/commands/set-temporary-product-registration/set-temporary-product-registration.command';
import { GetTemporaryProductRegistrationQuery } from '@products/application/queries/get-temporary-product-registration/get-temporary-product-registration.query';
import { TemporaryProductRegistrationReadModel } from '@products/application/queries/get-temporary-product-registration/temporary-product-registration.read-model';

import { SetTemporaryProductRegistrationDto } from './dto/set-temporary-product-registration.dto';

const TemporaryProductRegistrationSchema = {
  type: 'object',
  required: ['enabled'],
  properties: { enabled: { type: 'boolean', example: true } },
};

@ApiTags('Temporary products')
@ApiBearerAuth()
@Controller('temporary-product-registration')
export class TemporaryProductRegistrationController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...PRODUCTION_ROLES)
  @ApiOperation({
    summary: 'Whether products can be registered by their full name alone',
  })
  @ApiOkResponse({ schema: TemporaryProductRegistrationSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse({ description: 'Not a production role' })
  async get(): Promise<TemporaryProductRegistrationReadModel> {
    return this.queryBus.execute(new GetTemporaryProductRegistrationQuery());
  }

  @Put()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SystemAdmin)
  @ApiOperation({
    summary:
      'Switch the registration of temporary products on or off for the whole system',
  })
  @ApiOkResponse({ schema: TemporaryProductRegistrationSchema })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
  @ApiForbiddenResponse({ description: 'Not a System Admin user' })
  async set(
    @Body() body: SetTemporaryProductRegistrationDto,
  ): Promise<TemporaryProductRegistrationReadModel> {
    return this.commandBus.execute(
      new SetTemporaryProductRegistrationCommand(body.enabled),
    );
  }
}
