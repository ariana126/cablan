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

import { SeedProformaCustomerDto } from './seed-proformas.dto';

/** A line of a sales return: the invoice it takes back from and the pro-forma behind it, by number, and its amount. */
export class SeedReturnLineDto {
  /** `null` when its original line cannot be found. */
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @IsNotEmpty()
  invoiceNumber: string | null;

  /** `null` for a line of no pro-forma. */
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @IsNotEmpty()
  proformaNumber: string | null;

  /** In Rial, a whole number. */
  @IsInt()
  amount: number;
}

/** A sales return as Nosa holds it (area 7). */
export class SeedReturnDto {
  @IsString()
  @IsNotEmpty()
  number: string;

  @IsString()
  @IsCalendarDate()
  date: string;

  /** `null` for a customer matching no detail account. */
  @ValidateIf((_, value) => value !== null)
  @ValidateNested()
  @Type(() => SeedProformaCustomerDto)
  customer: SeedProformaCustomerDto | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SeedReturnLineDto)
  lines: SeedReturnLineDto[];
}

export class SeedReturnsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SeedReturnDto)
  returns: SeedReturnDto[];
}
