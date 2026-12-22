import { IsCalendarDate } from '@finance/infrastructure/http/is-calendar-date.validator';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { HELD_CHEQUE_MOVES } from '../in-memory-sales-documents';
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

/** One move of a received cheque after it was received, as Nosa holds it (area 5). */
export class SeedChequeMoveDto {
  @IsIn(HELD_CHEQUE_MOVES)
  to: 'collection' | 'bank' | 'bounced' | 'passed-on' | 'handed-back';

  @IsString()
  @IsCalendarDate()
  date: string;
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

  /** Its moves since, in order; absent or `[]` for a cheque still in hand. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SeedChequeMoveDto)
  moves?: SeedChequeMoveDto[];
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
