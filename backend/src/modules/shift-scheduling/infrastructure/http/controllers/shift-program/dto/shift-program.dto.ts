import { ApiProperty } from '@nestjs/swagger';
import { ShiftProgramKind } from '@shift-scheduling/domain/shift-program.aggregate';
import {
  HasOneItemPer,
  IsMinuteInstant,
  IsNameUpTo,
} from '@shift-scheduling/infrastructure/http/shift-scheduling.validators';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

import { ShiftDto, trimmed } from '../../shift.dto';

const KINDS: readonly ShiftProgramKind[] = ['one_time', 'repeating'];
const MAX_NAME_LENGTH = 100;
const MAX_CYCLE_DAYS = 366;

export class CycleDayDto {
  // `ValidateNested` lets a `null` item through; `IsObject` doesn't.
  @IsArray()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ShiftDto)
  @ApiProperty({
    type: ShiftDto,
    isArray: true,
    description: 'In any order; none for a closed day',
  })
  shifts: ShiftDto[];
}

/** A whole program, to define it or to replace every detail of it. */
export class ShiftProgramDto {
  @Transform(trimmed)
  @IsString()
  @IsNameUpTo(MAX_NAME_LENGTH)
  @ApiProperty({
    example: 'برنامه هفتگی',
    minLength: 1,
    maxLength: MAX_NAME_LENGTH,
  })
  name: string;

  @IsIn(KINDS)
  @ApiProperty({
    enum: KINDS,
    enumName: 'ShiftProgramKind',
    example: 'repeating',
  })
  kind: 'one_time' | 'repeating';

  @IsString()
  @IsMinuteInstant()
  @ApiProperty({
    format: 'date-time',
    example: '2027-01-02T02:30:00.000Z',
    description:
      'On a whole minute. Every day of the program begins at its clock time in Tehran',
  })
  startsAt: string;

  @IsInt()
  @Min(1)
  @Max(MAX_CYCLE_DAYS)
  @ApiProperty({
    type: 'integer',
    minimum: 1,
    maximum: MAX_CYCLE_DAYS,
    example: 7,
  })
  cycleDays: number;

  @IsArray()
  @HasOneItemPer('cycleDays')
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => CycleDayDto)
  @ApiProperty({
    type: CycleDayDto,
    isArray: true,
    description: 'Exactly `cycleDays` items',
  })
  days: CycleDayDto[];
}

/** `/shift-programs/:id`: a malformed id is a 400 on `id`. */
export class ShiftProgramIdParams {
  @IsUUID()
  id: string;
}
