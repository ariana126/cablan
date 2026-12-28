import { REASON_MAX_LENGTH } from '@finance/domain/value/reason';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDefined,
  IsInt,
  IsNotEmpty,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import { trimmed, whenReasonGiven } from '../../proforma/dto/settlement-reason';

/** The body of a decision on a receipt: allocated to sales, or set aside. */
export class ReceiptDecisionDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({
    description: 'The customer’s detail code',
    example: '02/1/002',
  })
  detailCode: string;

  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @ApiProperty({
    description: 'The row’s `receipt`',
    example: 'ln-884213',
  })
  receipt: string;

  @Transform(trimmed)
  @ValidateIf(whenReasonGiven)
  @IsString()
  @MaxLength(REASON_MAX_LENGTH)
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: REASON_MAX_LENGTH,
    description:
      'Why; trimmed. Required and not blank to set a receipt aside, and to allocate to sales one set aside (400 proforma-move-reason-required, the last refusal); kept when given for a pending one',
    example: 'واریز وام شریک است',
  })
  reason?: string | null;

  @IsDefined()
  @IsInt()
  @Min(0)
  @ApiProperty({
    description:
      'The row’s `version` as the user saw it; another current version is 409 customer-account-changed',
    example: 0,
  })
  version: number;

  /** The reason as the domain takes it: `null` when none was sent. */
  givenReason(): string | null {
    return this.reason ?? null;
  }
}
