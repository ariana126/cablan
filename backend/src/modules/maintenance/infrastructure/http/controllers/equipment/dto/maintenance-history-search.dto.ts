import { blankAsMissing } from '@maintenance/infrastructure/http/blank-as-missing';
import { IsMaintenanceInstant } from '@maintenance/infrastructure/http/is-maintenance-instant.validator';
import { MaintenanceShiftFilterDto } from '@maintenance/infrastructure/http/shift-filter.dto';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsISO8601,
  IsObject,
  IsOptional,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

/** Both bounds are checked as soon as either is given. */
function eitherBoundGiven(dto: MaintenanceHistorySearchDto): boolean {
  return dto.from !== undefined || dto.to !== undefined;
}

/**
 * An equipment's PM history filter (issues #114, #209): `shifts`, or `from`
 * and `to` together, or neither for the whole history. One bound alone is a
 * 400 `validation-error` here; `shifts` with a range, and `from` after `to`,
 * are the handler's `InvalidPmHistoryRange`, the same 400.
 */
export class MaintenanceHistorySearchDto {
  @Transform(blankAsMissing)
  @ValidateIf(eitherBoundGiven)
  @IsISO8601({ strict: true })
  @IsMaintenanceInstant()
  @ApiPropertyOptional({
    example: '2026-09-23T20:30:00.000Z',
    description:
      'ISO instant, inclusive, given together with `to` and not after it: jobs performed at or after it, and due dates from its Tehran day',
  })
  from?: string;

  @Transform(blankAsMissing)
  @ValidateIf(eitherBoundGiven)
  @IsISO8601({ strict: true })
  @IsMaintenanceInstant()
  @ApiPropertyOptional({
    example: '2026-09-25T20:29:00.000Z',
    description:
      'ISO instant, inclusive, given together with `from`: jobs performed at or before it, and due dates to its Tehran day',
  })
  to?: string;

  // `@IsObject` because `@ValidateNested` lets an entry that is itself a list
  // (`[[]]`) through.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(400)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => MaintenanceShiftFilterDto)
  @ApiPropertyOptional({
    type: MaintenanceShiftFilterDto,
    isArray: true,
    description:
      'Jobs performed during any of these shifts, and missed occurrences due on any of their dates; `[]` matches nothing. Not together with from or to',
  })
  shifts?: MaintenanceShiftFilterDto[];
}
