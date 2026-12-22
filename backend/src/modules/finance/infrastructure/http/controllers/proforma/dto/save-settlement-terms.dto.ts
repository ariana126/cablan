import { PROFORMA_MOVE_REASON_MAX_LENGTH } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import type {
  AmountKind,
  DueBasis,
  PaymentMethod,
  TermAmount,
  TermDue,
} from '@finance/domain/value/settlement-term';
import {
  AMOUNT_KINDS,
  DUE_BASES,
  PAYMENT_METHODS,
  SettlementTerm,
} from '@finance/domain/value/settlement-term';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDefined,
  IsEnum,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  registerDecorator,
  ValidateIf,
  ValidateNested,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

import { IsCalendarDate } from '../../../is-calendar-date.validator';
import {
  EXPECTED_VERSION_DESCRIPTION,
  SETTLEMENT_REASON_PROPERTY,
  trimmed,
  whenReasonGiven,
} from './settlement-reason';

/** The largest delivery number a schedule stores (a Postgres `integer`). */
export const MAX_DELIVERY_NUMBER = 2_147_483_647;
/** The most days a due date may follow its basis: a hundred years. */
export const MAX_DUE_DAYS = 36_500;

function termAmountMessage({ object }: ValidationArguments): string {
  return (object as SettlementTermDto).amountKind === 'percentage'
    ? 'amount must be a whole percentage from 1 to 100'
    : 'amount must be a whole number of Rials above 0';
}

/**
 * A term's amount for its kind: a whole number of Rials above 0 (at most
 * what a JSON number carries exactly) for a fixed amount, a whole 1–100 for
 * a percentage.
 */
export function IsTermAmount(options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isTermAmount',
      target: target.constructor,
      propertyName: propertyName.toString(),
      options: { message: termAmountMessage, ...options },
      validator: {
        validate(value: unknown, { object }: ValidationArguments): boolean {
          if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
            return false;
          }
          const highest =
            (object as SettlementTermDto).amountKind === 'percentage'
              ? 100
              : Number.MAX_SAFE_INTEGER;
          return value >= 1 && value <= highest;
        },
      },
    });
  };
}

/**
 * One term as the user entered it (design T2). Fields its amount kind or due
 * basis does not use are ignored, whatever they hold; those it uses are
 * checked here, so a malformed term is the usual 400 `validation-error`.
 */
export class SettlementTermDto {
  @IsDefined()
  @IsBoolean()
  @ApiProperty({ example: true })
  prepayment: boolean;

  @IsDefined()
  @IsEnum(AMOUNT_KINDS)
  @ApiProperty({ enum: [...AMOUNT_KINDS], example: 'percentage' })
  amountKind: AmountKind;

  @ValidateIf((term: SettlementTermDto) => term.amountKind !== 'remainder')
  @IsTermAmount()
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Rials > 0 for a fixed amount, a whole 1–100 for a percentage; ignored for the remainder',
    example: 30,
  })
  amount: number | null;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(PAYMENT_METHODS, { each: true })
  @ApiProperty({ enum: [...PAYMENT_METHODS], isArray: true, example: ['cash'] })
  methods: PaymentMethod[];

  @IsDefined()
  @IsEnum(DUE_BASES)
  @ApiProperty({ enum: [...DUE_BASES], example: 'after-approval' })
  dueBasis: DueBasis;

  @ValidateIf((term: SettlementTermDto) => term.dueBasis === 'date')
  @IsCalendarDate()
  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'A fixed date’s; ignored for the other bases',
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
    description: 'Days after the basis, ≥ 0; ignored for a fixed date',
    example: 3,
  })
  dueDays: number | null;

  @ValidateIf(
    (term: SettlementTermDto) =>
      term.dueBasis === 'after-delivery' || term.dueBasis === 'after-invoice',
  )
  @IsInt()
  @Min(1)
  @Max(MAX_DELIVERY_NUMBER)
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'The delivery an after-delivery or after-invoice term follows; ignored for the other bases',
    example: null,
  })
  deliveryNumber: number | null;

  /** The domain's term, from a body that passed validation. */
  toTerm(): SettlementTerm {
    return SettlementTerm.of({
      prepayment: this.prepayment,
      amount: this.termAmount(),
      methods: this.methods,
      due: this.termDue(),
    });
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

  private termDue(): TermDue {
    if (this.dueBasis === 'date') {
      return { basis: 'date', date: CalendarDate.fromString(this.dueDate!) };
    }
    if (this.dueBasis === 'after-approval') {
      return { basis: 'after-approval', days: this.dueDays! };
    }
    return {
      basis: this.dueBasis,
      days: this.dueDays!,
      deliveryNumber: this.deliveryNumber!,
    };
  }
}

/** A save of a pro-forma's settlement terms: the whole list, in the user's order. */
export class SaveSettlementTermsDto {
  @IsDefined()
  @IsInt()
  @Min(0)
  @ApiProperty({ description: EXPECTED_VERSION_DESCRIPTION, example: 0 })
  expectedVersion: number;

  @Transform(trimmed)
  @ValidateIf(whenReasonGiven)
  @IsString()
  @MaxLength(PROFORMA_MOVE_REASON_MAX_LENGTH)
  @ApiPropertyOptional(SETTLEMENT_REASON_PROPERTY)
  reason?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SettlementTermDto)
  @ApiProperty({
    type: SettlementTermDto,
    isArray: true,
    minItems: 1,
    description: 'At least one term',
  })
  terms: SettlementTermDto[];
}
