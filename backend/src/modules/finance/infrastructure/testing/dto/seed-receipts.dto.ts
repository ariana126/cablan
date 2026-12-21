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

/** A credit line on a customer's receivables ledger, as Nosa holds it (area 4). */
export class SeedReceiptDto {
  @IsString()
  @IsNotEmpty()
  voucherNumber: string;

  /** The voucher's date. */
  @IsString()
  @IsCalendarDate()
  date: string;

  @ValidateNested()
  @Type(() => SeedProformaCustomerDto)
  customer: SeedProformaCustomerDto;

  /** `null` for none. */
  @ValidateIf((_, value) => value !== null)
  @IsString()
  description: string | null;

  /** In Rial, a whole number. */
  @IsInt()
  amount: number;
}

/** A received cheque entered in a voucher for a customer, as Nosa holds it (area 4). */
export class SeedChequeDto {
  @IsString()
  @IsNotEmpty()
  voucherNumber: string;

  @IsString()
  @IsNotEmpty()
  number: string;

  /** `null` when not recorded. */
  @ValidateIf((_, value) => value !== null)
  @IsString()
  bank: string | null;

  @IsString()
  @IsCalendarDate()
  dueDate: string;

  @IsString()
  @IsNotEmpty()
  detailCode: string;

  /** In Rial, a whole number. */
  @IsInt()
  amount: number;
}

export class SeedReceiptsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SeedReceiptDto)
  receipts: SeedReceiptDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SeedChequeDto)
  cheques: SeedChequeDto[];
}
