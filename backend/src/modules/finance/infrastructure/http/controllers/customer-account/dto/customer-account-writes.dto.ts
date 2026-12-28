import { SettlementRowRequest } from '@finance/application/commands/account-write';
import { OpeningObligationRow } from '@finance/application/commands/record-opening-obligations/record-opening-obligations.command';
import { PROFORMA_MOVE_REASON_MAX_LENGTH } from '@finance/domain/proforma-status.aggregate';
import { ObligationSource } from '@finance/domain/value/account-amounts';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { openingSource } from '@finance/domain/value/opening-obligation';
import { ReturnDecisionRequest } from '@finance/domain/value/return-decision';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { IsCalendarDate } from '../../../is-calendar-date.validator';
import { IsGivenAlone } from '../../../is-given-alone.validator';
import { trimmed, whenReasonGiven } from '../../proforma/dto/settlement-reason';

/** A whole number of Rials a JSON number carries exactly. */
const MAX_RIALS = Number.MAX_SAFE_INTEGER;

const AMOUNT_DESCRIPTION =
  'In Rial, a whole number; 0 or less is 400 settlement-amount-zero, not a validation error';

const REASON_PROPERTY = {
  type: String,
  nullable: true,
  maxLength: PROFORMA_MOVE_REASON_MAX_LENGTH,
  description:
    'Why; trimmed. Required and not blank (400 proforma-move-reason-required, after the version)',
  example: 'اشتباه ثبت شد',
};

/** What every write on a customer account carries. */
export class CustomerAccountWriteDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({
    description: 'The customer’s detail code',
    example: '02/1/002',
  })
  detailCode: string;

  @IsDefined()
  @IsInt()
  @Min(0)
  @ApiProperty({
    description:
      'The account’s version the user saw (its page’s `version`); another current version is 409 customer-account-changed',
    example: 1,
  })
  expectedVersion: number;
}

/** A write that may need a reason. */
export class CustomerAccountReasonDto extends CustomerAccountWriteDto {
  @Transform(trimmed)
  @ValidateIf(whenReasonGiven)
  @IsString()
  @MaxLength(PROFORMA_MOVE_REASON_MAX_LENGTH)
  @ApiPropertyOptional(REASON_PROPERTY)
  reason?: string | null;

  /** The reason as the domain takes it: `null` when none was sent. */
  givenReason(): string | null {
    return this.reason ?? null;
  }
}

/**
 * One row of an allocation or a credit spend: an obligation of a pro-forma,
 * (area 3b) of an invoice with terms of its own, or an opening one of the
 * account — exactly one of the two references and `opening: true` is given (a
 * `null` is none, and so is `opening: false`).
 */
export class SettlementRowDto {
  @ValidateIf(
    (row: SettlementRowDto) =>
      isGiven(row.proformaReference) ||
      (!isGiven(row.invoiceReference) && row.opening !== true),
  )
  @IsString()
  @IsNotEmpty()
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'The obligation’s pro-forma; exactly one of proformaReference, invoiceReference and opening: true is given',
    example: 'in-memory-2',
  })
  proformaReference?: string | null;

  @ValidateIf((row: SettlementRowDto) => isGiven(row.invoiceReference))
  @IsString()
  @IsNotEmpty()
  @IsGivenAlone('proformaReference')
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'The invoice whose own terms made the obligation; exactly one of proformaReference, invoiceReference and opening: true is given',
    example: null,
  })
  invoiceReference?: string | null;

  @ValidateIf(
    (row: SettlementRowDto) => isGiven(row.opening) && row.opening !== false,
  )
  @IsBoolean()
  @IsGivenAlone('proformaReference')
  @IsGivenAlone('invoiceReference')
  @ApiPropertyOptional({
    type: Boolean,
    nullable: true,
    description:
      'true when obligationId is an opening obligation of this account; exactly one of proformaReference, invoiceReference and opening: true is given',
    example: null,
  })
  opening?: boolean | null;

  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: '6f1c1f5e-7a8b-4c2d-9e3f-0a1b2c3d4e5f' })
  obligationId: string;

  @IsDefined()
  @IsInt()
  @Min(-MAX_RIALS)
  @Max(MAX_RIALS)
  @ApiProperty({ description: AMOUNT_DESCRIPTION, example: 13_000_000 })
  amount: number;
}

function isGiven<T>(value: T | null | undefined): value is T {
  return value !== undefined && value !== null;
}

function rowsOf(
  rows: readonly SettlementRowDto[],
  detailCode: string,
): SettlementRowRequest[] {
  return rows.map((row) => ({
    source: sourceOf(row, detailCode),
    obligationId: row.obligationId,
    amount: BigInt(row.amount),
  }));
}

/** Whose obligation a validated row names. */
function sourceOf(row: SettlementRowDto, detailCode: string): ObligationSource {
  if (row.opening === true) return openingSource(detailCode);
  return isGiven(row.invoiceReference)
    ? { document: 'invoice', reference: row.invoiceReference }
    : { document: 'proforma', reference: row.proformaReference! };
}

export class AllocateReceiptDto extends CustomerAccountWriteDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'ln-884213' })
  receiptReference: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SettlementRowDto)
  @ApiProperty({ type: SettlementRowDto, isArray: true, minItems: 1 })
  rows: SettlementRowDto[];

  settlementRows(): SettlementRowRequest[] {
    return rowsOf(this.rows, this.detailCode);
  }
}

export class MoveToCreditDto extends CustomerAccountWriteDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'ln-884213' })
  receiptReference: string;

  @IsDefined()
  @IsInt()
  @Min(-MAX_RIALS)
  @Max(MAX_RIALS)
  @ApiProperty({ description: AMOUNT_DESCRIPTION, example: 12_000_000 })
  amount: number;
}

export class SpendCreditDto extends CustomerAccountWriteDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SettlementRowDto)
  @ApiProperty({ type: SettlementRowDto, isArray: true, minItems: 1 })
  rows: SettlementRowDto[];

  settlementRows(): SettlementRowRequest[] {
    return rowsOf(this.rows, this.detailCode);
  }
}

export class UndoAllocationDto extends CustomerAccountReasonDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: '9d0e3a52-1f4b-4c6e-8a7d-2b5c9e1f0a3d' })
  allocationId: string;
}

export class UndoCreditSpendDto extends CustomerAccountReasonDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: '9d0e3a52-1f4b-4c6e-8a7d-2b5c9e1f0a3d' })
  creditSpendId: string;
}

export class UndoCreditMoveDto extends CustomerAccountReasonDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: '9d0e3a52-1f4b-4c6e-8a7d-2b5c9e1f0a3d' })
  creditMoveId: string;
}

/** A decision on a bounced cheque. */
export class ReceiptReasonDto extends CustomerAccountReasonDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'ln-884213' })
  receiptReference: string;
}

export class SetOpeningCreditDto extends CustomerAccountReasonDto {
  @IsDefined()
  @IsInt()
  @Min(0)
  @Max(MAX_RIALS)
  @ApiProperty({
    description: 'In Rial, a whole number ≥ 0',
    example: 25_000_000,
  })
  amount: number;
}

/** One debt from before finance's start. */
export class OpeningObligationRowDto {
  @IsDefined()
  @IsInt()
  @Min(0)
  @Max(MAX_RIALS)
  @ApiProperty({
    description:
      'In Rial, a whole number ≥ 0; 0 is 400 opening-obligation-amount-zero, not a validation error',
    example: 10_000_000,
  })
  amount: number;

  @IsDefined()
  @IsString()
  @IsCalendarDate()
  @ApiProperty({
    format: 'date',
    description: 'Any day: an old debt may already be overdue',
    example: '2027-01-05',
  })
  dueDate: string;
}

export class RecordOpeningObligationsDto extends CustomerAccountReasonDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OpeningObligationRowDto)
  @ApiProperty({
    type: OpeningObligationRowDto,
    isArray: true,
    minItems: 1,
    description: 'Each becomes a firm obligation of its own',
  })
  rows: OpeningObligationRowDto[];

  obligationRows(): OpeningObligationRow[] {
    return this.rows.map(({ amount, dueDate }) => ({
      amount: BigInt(amount),
      dueDate: CalendarDate.fromString(dueDate),
    }));
  }
}

export class UndoOpeningObligationDto extends CustomerAccountReasonDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: '9d0e3a52-1f4b-4c6e-8a7d-2b5c9e1f0a3d' })
  openingObligationId: string;
}

/** What the return takes off one obligation of its invoice. */
export class ReturnReductionDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: '6f1c1f5e-7a8b-4c2d-9e3f-0a1b2c3d4e5f' })
  obligationId: string;

  @IsDefined()
  @IsInt()
  @Min(-MAX_RIALS)
  @Max(MAX_RIALS)
  @ApiProperty({ description: AMOUNT_DESCRIPTION, example: 7_000_000 })
  amount: number;
}

export class ReturnForecastDto {
  @IsDefined()
  @IsInt()
  @Min(-MAX_RIALS)
  @Max(MAX_RIALS)
  @ApiProperty({
    description:
      'In Rial, from 1 to the return’s amount (400 return-forecast-amount-invalid)',
    example: 20_000_000,
  })
  amount: number;

  @IsDefined()
  @IsString()
  @IsCalendarDate()
  @ApiProperty({
    format: 'date',
    description:
      'Not before the return’s date (400 return-forecast-before-return)',
    example: '2027-03-10',
  })
  date: string;

  @IsDefined()
  @IsInt()
  @Min(0)
  @ApiProperty({
    description:
      'The pro-forma’s version the user saw (the proposal’s `proformaVersion`); another is 409 proforma-changed',
    example: 4,
  })
  expectedProformaVersion: number;
}

/** (Area 7) what a sales return does. */
export class DecideReturnDto extends CustomerAccountWriteDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: 'ret-7811-10347-1405090801' })
  partReference: string;

  @IsDefined()
  @IsInt()
  @Min(0)
  @Max(MAX_RIALS)
  @ApiProperty({
    description:
      'In Rial, the return’s amount the user saw; another in Nosa now is 409 return-amount-changed',
    example: 20_000_000,
  })
  expectedAmount: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReturnReductionDto)
  @ApiProperty({
    type: ReturnReductionDto,
    isArray: true,
    description: '[] when the invoice owes nothing: all of it is credit',
  })
  rows: ReturnReductionDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => ReturnForecastDto)
  @ApiPropertyOptional({
    type: ReturnForecastDto,
    nullable: true,
    description: 'Given when goods go back into the pro-forma’s forecast',
  })
  forecast?: ReturnForecastDto | null;

  request(): ReturnDecisionRequest {
    return {
      partReference: this.partReference,
      expectedAmount: BigInt(this.expectedAmount),
      rows: this.rows.map(({ obligationId, amount }) => ({
        obligationId,
        amount: BigInt(amount),
      })),
      forecast: isGiven(this.forecast)
        ? {
            amount: BigInt(this.forecast.amount),
            date: CalendarDate.fromString(this.forecast.date),
            expectedProformaVersion: this.forecast.expectedProformaVersion,
          }
        : null,
    };
  }
}

export class UndoReturnDecisionDto extends CustomerAccountReasonDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({ example: '9d0e3a52-1f4b-4c6e-8a7d-2b5c9e1f0a3d' })
  decisionId: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'The pro-forma’s version the user saw (the decision’s `proformaVersion`); needed when the decision put goods back into forecast (409 proforma-changed)',
    example: 5,
  })
  expectedProformaVersion?: number | null;
}
