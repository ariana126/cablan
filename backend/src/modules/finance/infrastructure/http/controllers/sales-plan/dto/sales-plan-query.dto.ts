import {
  PLAN_PERIOD_UNITS,
  type PlanPeriodUnit,
} from '@finance/domain/value/plan-periods';
import { IsCalendarDate } from '@finance/infrastructure/http/is-calendar-date.validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

// Years 1900–2999: far past anything finance holds, short of where a Jalali
// month's end leaves the four-digit years — and a Jalali date sent as if it
// were ISO is refused rather than read as the fifteenth century.
const PLAUSIBLE_YEAR = /^(?:19|2\d)\d{2}-/;

/** What to show of the sales plan (area 6): the rows' length, the range and the customer, each optional. */
export class SalesPlanQueryDto {
  @IsOptional()
  @IsEnum(PLAN_PERIOD_UNITS)
  @ApiPropertyOptional({
    enum: [...PLAN_PERIOD_UNITS],
    default: 'month',
    description: 'A row per Jalali month, or per day',
  })
  by?: PlanPeriodUnit;

  @IsOptional()
  @IsCalendarDate()
  @Matches(PLAUSIBLE_YEAR, { message: 'from must be in the years 1900–2999' })
  @ApiPropertyOptional({
    format: 'date',
    description:
      'The first day of the current Jalali month when left out; by month, widened to its whole month',
    example: '2026-12-22',
  })
  from?: string;

  @IsOptional()
  @IsCalendarDate()
  @Matches(PLAUSIBLE_YEAR, { message: 'to must be in the years 1900–2999' })
  @ApiPropertyOptional({
    format: 'date',
    description:
      'When left out: by day, the end of `from`’s Jalali month; by month, the month of the last amount, at most 120 months from `from`’s',
    example: '2027-03-20',
  })
  to?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @ApiPropertyOptional({
    description: 'One customer’s detail code; every customer when left out',
    example: '02/1/002',
  })
  detailCode?: string;
}
