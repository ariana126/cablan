import { IsCalendarDate } from '@finance/infrastructure/http/is-calendar-date.validator';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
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

  /** Nosa's payment method name; absent or `null` for none (area 2). */
  @IsOptional()
  @IsString()
  paymentMethod?: string | null;

  /** Nosa's description of the pro-forma; absent or `null` for none (area 2). */
  @IsOptional()
  @IsString()
  description?: string | null;
}

export class SeedProformasDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SeedProformaDto)
  proformas: SeedProformaDto[];
}
