import { Identity, SHIFT_PLANNER_ROLES } from '@framework/domain';
import {
  EntityNotFoundSchema,
  JwtAuthGuard,
  JwtUnauthorizedSchema,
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
import { CancelShiftProgramCommand } from '@shift-scheduling/application/commands/cancel-shift-program/cancel-shift-program.command';
import { DefineShiftProgramCommand } from '@shift-scheduling/application/commands/define-shift-program/define-shift-program.command';
import { EditShiftProgramCommand } from '@shift-scheduling/application/commands/edit-shift-program/edit-shift-program.command';
import { ListShiftProgramsQuery } from '@shift-scheduling/application/queries/list-shift-programs/list-shift-programs.query';
import { ShiftProgramReadModel } from '@shift-scheduling/application/queries/list-shift-programs/shift-program.read-model';
import { PlannedShiftProgram } from '@shift-scheduling/application/service/planned-shift-program';
import {
  CreatedShiftProgramSchema,
  ShiftOutsideDaySchema,
  ShiftProgramAlreadyStartedSchema,
  ShiftProgramsSchema,
  ShiftProgramStartsTooEarlySchema,
  ShiftsOverlapSchema,
} from '@shift-scheduling/infrastructure/http/shift-scheduling-schemas';

import { shiftSpecsOf } from '../shift.dto';
import { ShiftProgramDto, ShiftProgramIdParams } from './dto/shift-program.dto';

const INVALID_PROGRAM = {
  description:
    '`validation-error`, or shifts of a cycle day that overlap or run past its end',
  schema: {
    oneOf: [ValidationErrorSchema, ShiftsOverlapSchema, ShiftOutsideDaySchema],
  },
};

/** «برنامه شیفت»: the programs the factory's shifts follow from. */
@ApiTags('Shift Programs')
@ApiBearerAuth()
@Controller('shift-programs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...SHIFT_PLANNER_ROLES)
@ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
@ApiForbiddenResponse({ description: 'Not a shift planner' })
export class ShiftProgramController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List every shift program with its status, as defined in order',
  })
  @ApiOkResponse({ schema: ShiftProgramsSchema })
  async list(): Promise<ShiftProgramReadModel[]> {
    return this.queryBus.execute(new ListShiftProgramsQuery());
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Define a shift program, from the end of the current shift or of a later one',
  })
  @ApiCreatedResponse({ schema: CreatedShiftProgramSchema })
  @ApiBadRequestResponse(INVALID_PROGRAM)
  @ApiConflictResponse({ schema: ShiftProgramStartsTooEarlySchema })
  async define(@Body() body: ShiftProgramDto): Promise<{ id: string }> {
    return this.commandBus.execute(
      new DefineShiftProgramCommand(plannedProgram(body)),
    );
  }

  @Put(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Replace every detail of a program that has not started',
  })
  @ApiNoContentResponse({ description: 'Shift program edited' })
  @ApiBadRequestResponse(INVALID_PROGRAM)
  @ApiNotFoundResponse({ schema: EntityNotFoundSchema })
  @ApiConflictResponse({
    description:
      '`shift-program-already-started`, whatever the new start; or `shift-program-starts-too-early`',
    schema: {
      oneOf: [
        ShiftProgramAlreadyStartedSchema,
        ShiftProgramStartsTooEarlySchema,
      ],
    },
  })
  async edit(
    @Param() params: ShiftProgramIdParams,
    @Body() body: ShiftProgramDto,
  ): Promise<void> {
    await this.commandBus.execute(
      new EditShiftProgramCommand(
        Identity.fromString(params.id),
        plannedProgram(body),
      ),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cancel a program that has not started' })
  @ApiNoContentResponse({ description: 'Shift program cancelled' })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  @ApiNotFoundResponse({ schema: EntityNotFoundSchema })
  @ApiConflictResponse({ schema: ShiftProgramAlreadyStartedSchema })
  async cancel(@Param() params: ShiftProgramIdParams): Promise<void> {
    await this.commandBus.execute(
      new CancelShiftProgramCommand(Identity.fromString(params.id)),
    );
  }
}

function plannedProgram(body: ShiftProgramDto): PlannedShiftProgram {
  return {
    name: body.name,
    kind: body.kind,
    startsAt: new Date(body.startsAt),
    cycleDays: body.cycleDays,
    days: body.days.map(({ shifts }) => shiftSpecsOf(shifts)),
  };
}
