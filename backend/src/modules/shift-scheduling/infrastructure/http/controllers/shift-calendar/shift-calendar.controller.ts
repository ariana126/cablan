import { ShiftRef } from '@framework/application';
import {
  Identity,
  SHIFT_CALENDAR_READER_ROLES,
  SHIFT_PLANNER_ROLES,
} from '@framework/domain';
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
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
  Query,
  Res,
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
import { CorrectShiftDayCommand } from '@shift-scheduling/application/commands/correct-shift-day/correct-shift-day.command';
import { CurrentShiftReadModel } from '@shift-scheduling/application/queries/get-current-shift/current-shift.read-model';
import { GetCurrentShiftQuery } from '@shift-scheduling/application/queries/get-current-shift/get-current-shift.query';
import { GetShiftDaysQuery } from '@shift-scheduling/application/queries/get-shift-days/get-shift-days.query';
import { ShiftDayReadModel } from '@shift-scheduling/application/queries/get-shift-days/shift-day.read-model';
import { ListRecentShiftsQuery } from '@shift-scheduling/application/queries/list-recent-shifts/list-recent-shifts.query';
import {
  CurrentShiftCannotBeCorrectedSchema,
  CurrentShiftSchema,
  RecentShiftsSchema,
  ShiftDayNotFoundSchema,
  ShiftDaysSchema,
  ShiftOutsideDaySchema,
  ShiftsOverlapSchema,
} from '@shift-scheduling/infrastructure/http/shift-scheduling-schemas';
import type { Response } from 'express';

import { shiftSpecsOf } from '../shift.dto';
import {
  CorrectShiftDayDto,
  RecentShiftsQueryDto,
  ShiftDayParams,
  ShiftDaysQueryDto,
} from './dto/shift-calendar.dto';

/** The factory's shifts day by day, as the programs and corrections make them. */
@ApiTags('Shift Calendar')
@ApiBearerAuth()
@Controller('shift-calendar')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiUnauthorizedResponse({ schema: JwtUnauthorizedSchema })
export class ShiftCalendarController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  @Get('days')
  @Roles(...SHIFT_CALENDAR_READER_ROLES)
  @ApiOperation({
    summary: 'The shift days that start on a range of Tehran dates, in order',
  })
  @ApiOkResponse({ schema: ShiftDaysSchema })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  async days(@Query() query: ShiftDaysQueryDto): Promise<ShiftDayReadModel[]> {
    return this.queryBus.execute(
      new GetShiftDaysQuery(
        query.from,
        query.to,
        query.withoutProgramId === undefined
          ? null
          : Identity.fromString(query.withoutProgramId),
      ),
    );
  }

  @Get('current')
  @Roles(...SHIFT_CALENDAR_READER_ROLES)
  @ApiOperation({ summary: 'The shift, or closed stretch, running now' })
  @ApiOkResponse({ schema: CurrentShiftSchema })
  async current(@Res() response: Response): Promise<void> {
    const shift = await this.queryBus.execute<
      GetCurrentShiftQuery,
      CurrentShiftReadModel | null
    >(new GetCurrentShiftQuery());
    // Written by hand: Nest answers a returned `null` with an empty body.
    response.json(shift);
  }

  @Get('recent-shifts')
  @Roles(...SHIFT_CALENDAR_READER_ROLES)
  @ApiOperation({
    summary:
      'The shifts a preset means now, each day and name once, in time order',
  })
  @ApiOkResponse({ schema: RecentShiftsSchema })
  @ApiBadRequestResponse({ schema: ValidationErrorSchema })
  async recentShifts(
    @Query() query: RecentShiftsQueryDto,
  ): Promise<ShiftRef[]> {
    return this.queryBus.execute(new ListRecentShiftsQuery(query.preset));
  }

  @Put('days/:date')
  @Roles(...SHIFT_PLANNER_ROLES)
  @ApiForbiddenResponse({ description: 'Not a shift planner' })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Replace the shifts of one shift day, past or future',
  })
  @ApiNoContentResponse({ description: 'Shift day corrected' })
  @ApiBadRequestResponse({
    description:
      '`validation-error`, or shifts that overlap or run past the end of the day',
    schema: {
      oneOf: [
        ValidationErrorSchema,
        ShiftsOverlapSchema,
        ShiftOutsideDaySchema,
      ],
    },
  })
  @ApiNotFoundResponse({ schema: ShiftDayNotFoundSchema })
  @ApiConflictResponse({ schema: CurrentShiftCannotBeCorrectedSchema })
  async correct(
    @Param() params: ShiftDayParams,
    @Body() body: CorrectShiftDayDto,
  ): Promise<void> {
    await this.commandBus.execute(
      new CorrectShiftDayCommand(
        params.date,
        body.startsAt === undefined ? null : new Date(body.startsAt),
        shiftSpecsOf(body.shifts),
      ),
    );
  }
}
