import { MaintenanceShiftFilterDto } from '@maintenance/infrastructure/http/shift-filter.dto';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

/** An empty or `null` value is no filter, as an absent one. */
export function blankAsMissing({ value }: { value: unknown }): unknown {
  return value === '' || value === null ? undefined : value;
}

/**
 * The QC records' filters (issue #119), each optional and combinable, but
 * `shifts` not with `from`/`to`. That, and `from` after `to`, are a 400
 * `validation-error` on `shifts` and `from` (the handler's
 * `InvalidQcExecutionRange`). They narrow the records, never what an
 * interval is measured from.
 */
export class QcExecutionSearchDto {
  @Transform(blankAsMissing)
  @IsOptional()
  @IsISO8601({ strict: true })
  @ApiPropertyOptional({
    example: '2026-09-23T20:30:00.000Z',
    description: 'ISO instant, inclusive: records performed at or after it',
  })
  from?: string;

  @Transform(blankAsMissing)
  @IsOptional()
  @IsISO8601({ strict: true })
  @ApiPropertyOptional({
    example: '2026-09-25T20:29:00.000Z',
    description: 'ISO instant, inclusive: records performed at or before it',
  })
  to?: string;

  @Transform(blankAsMissing)
  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({ example: '550e8400-e29b-41d4-a716-446655440000' })
  equipmentId?: string;

  @Transform(blankAsMissing)
  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({ example: '550e8400-e29b-41d4-a716-446655440000' })
  activityId?: string;

  @Transform(blankAsMissing)
  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'The user who made the record',
  })
  performedById?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({
    example: 'TR-10',
    description:
      'Records whose tracking number contains it, case-insensitive, trimmed; blank is no filter',
  })
  trackingNumber?: string;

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
      'Records performed during any of these shifts; `[]` matches nothing',
  })
  shifts?: MaintenanceShiftFilterDto[];
}

/** `/qc-executions/:id` — a malformed id is a 400 on `id`. */
export class QcExecutionIdParams {
  @IsUUID()
  id: string;
}
