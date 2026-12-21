import { PROFORMA_MOVE_REASON_MAX_LENGTH } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import type { ConversionRequest } from '@finance/domain/value/conversion-proposal';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsDefined,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { IsCalendarDate } from '../../../is-calendar-date.validator';
import {
  EXPECTED_VERSION_DESCRIPTION,
  trimmed,
  whenReasonGiven,
} from './settlement-reason';

/** A whole number of Rials a JSON number carries exactly. */
const MAX_RIALS = Number.MAX_SAFE_INTEGER;

/** One firm obligation of the conversion, at a term position the proposal holds. */
export class ConversionFirmDto {
  @IsDefined()
  @IsInt()
  @Min(0)
  @ApiProperty({
    description:
      'The proposal’s term position; exactly the proposal’s, once each (else 400 validation-error)',
    example: 1,
  })
  termPosition: number;

  @IsDefined()
  @IsInt()
  @Min(0)
  @Max(MAX_RIALS)
  @ApiProperty({
    description: 'In Rial; 0 is 400 conversion-firm-amount-zero',
    example: 7_000_000,
  })
  amount: number;

  @IsDefined()
  @IsCalendarDate()
  @ApiProperty({ format: 'date', example: '2027-01-22' })
  dueDate: string;
}

/** How much one active forecast shrinks, and its remainder's date. */
export class ConversionShrinkDto {
  @IsDefined()
  @IsString()
  @ApiProperty({
    description:
      'An active forecast’s id, once each (else 400 validation-error); one left out shrinks 0, its date kept',
  })
  obligationId: string;

  @IsDefined()
  @IsInt()
  @Min(0)
  @Max(MAX_RIALS)
  @ApiProperty({ description: 'In Rial', example: 7_000_000 })
  shrink: number;

  @IsDefined()
  @IsCalendarDate()
  @ApiProperty({ format: 'date', example: '2027-01-25' })
  remainderDueDate: string;
}

/** The reason of a conversion or its undo, validated only when sent. */
const CONVERSION_REASON_PROPERTY = {
  type: String,
  nullable: true,
  maxLength: PROFORMA_MOVE_REASON_MAX_LENGTH,
  example: null,
};

/** A conversion of an invoice into firm obligations: the proposal as sent back, perhaps changed. */
export class ConvertInvoiceDto {
  @IsDefined()
  @IsInt()
  @Min(0)
  @ApiProperty({ description: EXPECTED_VERSION_DESCRIPTION, example: 3 })
  expectedVersion: number;

  @IsDefined()
  @IsInt()
  @Min(0)
  @Max(MAX_RIALS)
  @ApiProperty({
    description:
      'The invoice’s amount for the pro-forma the proposal was made from; another amount now is 409 invoice-amount-changed',
    example: 10_000_000,
  })
  expectedInvoiceAmount: number;

  @Transform(trimmed)
  @ValidateIf(whenReasonGiven)
  @IsString()
  @MaxLength(PROFORMA_MOVE_REASON_MAX_LENGTH)
  @ApiPropertyOptional({
    ...CONVERSION_REASON_PROPERTY,
    description:
      'Why; trimmed. Required and not blank only when a row differs from the proposal (400 proforma-move-reason-required)',
  })
  reason?: string | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ConversionFirmDto)
  @ApiProperty({ type: ConversionFirmDto, isArray: true })
  firm: ConversionFirmDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ConversionShrinkDto)
  @ApiProperty({ type: ConversionShrinkDto, isArray: true })
  shrinks: ConversionShrinkDto[];

  /** The domain's request, from a body that passed validation. */
  toRequest(): ConversionRequest {
    return {
      firm: this.firm.map((row) => ({
        termPosition: row.termPosition,
        amount: BigInt(row.amount),
        dueDate: CalendarDate.fromString(row.dueDate),
      })),
      shrinks: this.shrinks.map((row) => ({
        obligationId: row.obligationId,
        shrink: BigInt(row.shrink),
        remainderDueDate: CalendarDate.fromString(row.remainderDueDate),
      })),
    };
  }
}

/** An undo of an invoice's conversion. */
export class UndoConversionDto {
  @IsDefined()
  @IsInt()
  @Min(0)
  @ApiProperty({ description: EXPECTED_VERSION_DESCRIPTION, example: 4 })
  expectedVersion: number;

  @Transform(trimmed)
  @ValidateIf(whenReasonGiven)
  @IsString()
  @MaxLength(PROFORMA_MOVE_REASON_MAX_LENGTH)
  @ApiPropertyOptional({
    ...CONVERSION_REASON_PROPERTY,
    description:
      'Why; trimmed. Missing or blank is 400 proforma-move-reason-required, after the other checks',
  })
  reason?: string | null;
}
