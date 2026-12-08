import { IsCalendarDate } from '@finance/infrastructure/http/is-calendar-date.validator';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsString,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class SeedProformaCustomerDto {
  @IsString()
  @IsNotEmpty()
  detailCode: string;

  @IsString()
  @IsNotEmpty()
  name: string;
}

/** A pro-forma as Nosa holds it, series included. */
export class SeedProformaDto {
  @IsInt()
  series: number;

  @IsString()
  @IsNotEmpty()
  number: string;

  @IsString()
  @IsCalendarDate()
  date: string;

  /** `null` for a pro-forma with no validity date. */
  @ValidateIf((_, value) => value !== null)
  @IsCalendarDate()
  validUntil: string | null;

  /** `null` for a customer matching no detail account. */
  @ValidateIf((_, value) => value !== null)
  @ValidateNested()
  @Type(() => SeedProformaCustomerDto)
  customer: SeedProformaCustomerDto | null;

  /** In Rial, a whole number. */
  @IsInt()
  finalAmount: number;
}

export class SeedProformasDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SeedProformaDto)
  proformas: SeedProformaDto[];
}
