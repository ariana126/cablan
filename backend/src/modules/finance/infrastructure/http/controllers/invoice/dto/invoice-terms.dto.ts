import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import type {
  InvoiceDueBasis,
  InvoiceTerm,
} from '@finance/domain/value/invoice-terms';
import { INVOICE_DUE_BASES } from '@finance/domain/value/invoice-terms';
import type {
  AmountKind,
  PaymentMethod,
  TermAmount,
} from '@finance/domain/value/settlement-term';
import {
  AMOUNT_KINDS,
  PAYMENT_METHODS,
} from '@finance/domain/value/settlement-term';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsDefined,
  IsEnum,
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
  IsTermAmount,
  MAX_DUE_DAYS,
} from '../../proforma/dto/save-settlement-terms.dto';
import {
  SETTLEMENT_REASON_PROPERTY,
  trimmed,
  whenReasonGiven,
} from '../../proforma/dto/settlement-reason';

const VERSION_DESCRIPTION =
  'The invoice’s version the user saw (its detail’s `version`); another current version is 409 invoice-agreement-changed';

/**
 * One instalment of an invoice's terms as the user entered it (area 3b).
 * Fields its amount kind or due basis does not use are ignored, whatever
 * they hold; those it uses are checked here.
 */
export class InvoiceTermDto {
  @IsDefined()
  @IsEnum(AMOUNT_KINDS)
  @ApiProperty({ enum: [...AMOUNT_KINDS], example: 'percentage' })
  amountKind: AmountKind;

  @ValidateIf((term: InvoiceTermDto) => term.amountKind !== 'remainder')
  @IsTermAmount()
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Rials > 0 for a fixed amount, a whole 1–100 for a percentage; ignored for the remainder',
    example: 40,
  })
  amount: number | null;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(PAYMENT_METHODS, { each: true })
  @ApiProperty({ enum: [...PAYMENT_METHODS], isArray: true, example: ['cash'] })
  methods: PaymentMethod[];

  @IsDefined()
  @IsEnum(INVOICE_DUE_BASES)
  @ApiProperty({ enum: [...INVOICE_DUE_BASES], example: 'after-invoice' })
  dueBasis: InvoiceDueBasis;

  @ValidateIf((term: InvoiceTermDto) => term.dueBasis === 'date')
  @IsCalendarDate()
  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'A fixed date’s; ignored for days after the invoice',
    example: null,
  })
  dueDate: string | null;

  @ValidateIf((term: { dueBasis?: unknown }) => term.dueBasis !== 'date')
  @IsInt()
  @Min(0)
  @Max(MAX_DUE_DAYS)
  @ApiProperty({
    type: Number,
    nullable: true,
    maximum: MAX_DUE_DAYS,
    description: 'Days after the invoice’s date, ≥ 0; ignored for a fixed date',
    example: 0,
  })
  dueDays: number | null;

  /** The domain's instalment, from a body that passed validation. */
  toTerm(): InvoiceTerm {
    return {
      amount: this.termAmount(),
      methods: this.methods,
      due:
        this.dueBasis === 'date'
          ? { basis: 'date', date: CalendarDate.fromString(this.dueDate!) }
          : { basis: 'after-invoice', days: this.dueDays! },
    };
  }

  private termAmount(): TermAmount {
    if (this.amountKind === 'fixed') {
      return { kind: 'fixed', rials: BigInt(this.amount!) };
    }
    if (this.amountKind === 'percentage') {
      return { kind: 'percentage', percent: this.amount! };
    }
    return { kind: 'remainder' };
  }
}

/** A save of an invoice's terms: the whole list, in the user's order. */
export class SaveInvoiceTermsDto {
  @IsDefined()
  @IsInt()
  @Min(0)
  @ApiProperty({ description: VERSION_DESCRIPTION, example: 0 })
  expectedVersion: number;

  @IsDefined()
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  @ApiProperty({
    description:
      'In Rial, the amount without a pro-forma the user saw; another one now is 409 sales-invoice-amount-changed',
    example: 50_000_000,
  })
  expectedAmount: number;

  @Transform(trimmed)
  @ValidateIf(whenReasonGiven)
  @IsString()
  @MaxLength(SETTLEMENT_REASON_PROPERTY.maxLength)
  @ApiPropertyOptional({
    ...SETTLEMENT_REASON_PROPERTY,
    description:
      'Why; trimmed. Required and not blank while terms are in force (400 proforma-move-reason-required)',
  })
  reason?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => InvoiceTermDto)
  @ApiProperty({
    type: InvoiceTermDto,
    isArray: true,
    minItems: 1,
    description: 'At least one instalment, adding up to the expected amount',
  })
  terms: InvoiceTermDto[];
}

/** A removal of an invoice's terms. */
export class RemoveInvoiceTermsDto {
  @IsDefined()
  @IsInt()
  @Min(0)
  @ApiProperty({ description: VERSION_DESCRIPTION, example: 1 })
  expectedVersion: number;

  @Transform(trimmed)
  @ValidateIf(whenReasonGiven)
  @IsString()
  @MaxLength(SETTLEMENT_REASON_PROPERTY.maxLength)
  @ApiPropertyOptional({
    ...SETTLEMENT_REASON_PROPERTY,
    description:
      'Why; trimmed. Required and not blank (400 proforma-move-reason-required)',
    example: 'اشتباه ثبت شد',
  })
  reason?: string | null;
}
