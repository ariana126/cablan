import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  RECENT_SHIFTS_PRESETS,
  type RecentShiftsPreset,
} from '@shift-scheduling/domain/service/recent-shifts';
import {
  IsMinuteInstant,
  IsShiftDate,
  IsWithinDaysFrom,
} from '@shift-scheduling/infrastructure/http/shift-scheduling.validators';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { ShiftDto } from '../../shift.dto';

const MAX_DAYS = 62;

export class ShiftDaysQueryDto {
  @IsString()
  @IsShiftDate()
  @ApiProperty({
    format: 'date',
    example: '2027-01-02',
    description: 'The first Tehran date, Gregorian, years 2000–2100',
  })
  from: string;

  @IsString()
  @IsShiftDate()
  @IsWithinDaysFrom('from', MAX_DAYS)
  @ApiProperty({
    format: 'date',
    example: '2027-01-08',
    description: `The last Tehran date, included; at most ${MAX_DAYS} dates with \`from\``,
  })
  to: string;

  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description:
      'Reads the calendar as if this program did not exist, which is what its edited start is checked against',
  })
  withoutProgramId?: string;
}

export class RecentShiftsQueryDto {
  @IsIn(RECENT_SHIFTS_PRESETS)
  @Type(() => String)
  @ApiProperty({ enum: RECENT_SHIFTS_PRESETS, example: 'previous' })
  preset: RecentShiftsPreset;
}

/** `/shift-calendar/days/:date` */
export class ShiftDayParams {
  @IsString()
  @IsShiftDate()
  @ApiProperty({
    format: 'date',
    example: '2027-01-06',
    description: 'The Tehran date the day starts on, Gregorian',
  })
  date: string;
}

export class CorrectShiftDayDto {
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ShiftDto)
  @ApiProperty({
    type: ShiftDto,
    isArray: true,
    description:
      'All the shifts of the day, in any order; none for a closed day',
  })
  shifts: ShiftDto[];

  // Left out is one thing; an explicit `null` is a mistake.
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @IsMinuteInstant()
  @ApiPropertyOptional({
    format: 'date-time',
    example: '2027-01-06T02:30:00.000Z',
    description:
      'When the day meant starts, since two can start on one date. Left out, the first of the date',
  })
  startsAt?: string;
}
