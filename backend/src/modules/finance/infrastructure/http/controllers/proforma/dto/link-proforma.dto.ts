import { PROFORMA_MOVE_REASON_MAX_LENGTH } from '@finance/domain/proforma-status.aggregate';
import type { LinkKind } from '@finance/domain/value/proforma-link';
import { LINK_KINDS } from '@finance/domain/value/proforma-link';
import type { ProformaStatusName } from '@finance/domain/value/proforma-status-name';
import { PROFORMA_STATUS_NAMES } from '@finance/domain/value/proforma-status-name';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDefined,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import { expectedAmountProperty, whenSent } from './expected-ending.dto';
import {
  EXPECTED_VERSION_DESCRIPTION,
  trimmed,
  whenReasonGiven,
} from './settlement-reason';

/** Links this new pro-forma to the old one it replaces or adds to (area 7b). */
export class LinkProformaDto {
  @IsDefined()
  @IsEnum(LINK_KINDS)
  @ApiProperty({
    enum: [...LINK_KINDS],
    description:
      'A replacement voids the old one, or closes it when an invoice of it is converted; an add-on leaves it as it is',
    example: 'replacement',
  })
  kind: LinkKind;

  @IsString()
  @IsNotEmpty()
  @ApiProperty({
    description: 'The old pro-forma’s reference',
    example: 'in-memory-1',
  })
  targetReference: string;

  @IsInt()
  @Min(0)
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: EXPECTED_VERSION_DESCRIPTION,
    example: 0,
  })
  expectedVersion: number;

  @IsDefined()
  @IsEnum(PROFORMA_STATUS_NAMES)
  @ApiProperty({
    enum: [...PROFORMA_STATUS_NAMES],
    description:
      'The old pro-forma’s status the user saw; a different current one is 409 proforma-status-changed',
    example: 'approved',
  })
  expectedTargetStatus: ProformaStatusName;

  @ValidateIf(whenSent('expectedToCredit'))
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  @ApiPropertyOptional(expectedAmountProperty('toCredit'))
  expectedToCredit?: number;

  @ValidateIf(whenSent('expectedReleased'))
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  @ApiPropertyOptional(expectedAmountProperty('released'))
  expectedReleased?: number;

  @Transform(trimmed)
  @ValidateIf(whenReasonGiven)
  @IsString()
  @MaxLength(PROFORMA_MOVE_REASON_MAX_LENGTH)
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: PROFORMA_MOVE_REASON_MAX_LENGTH,
    description:
      'Why; trimmed. Required and not blank for a replacement (400 proforma-move-reason-required), optional for an add-on',
    example: 'تغییر سایز کابل',
  })
  reason?: string | null;
}

/** Removes this new pro-forma's link in force. */
export class RemoveProformaLinkDto {
  @IsInt()
  @Min(0)
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: `The link’s \`holderVersion\`. ${EXPECTED_VERSION_DESCRIPTION}`,
    example: 1,
  })
  expectedVersion: number;

  @Transform(trimmed)
  @ValidateIf(whenReasonGiven)
  @IsString()
  @MaxLength(PROFORMA_MOVE_REASON_MAX_LENGTH)
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: PROFORMA_MOVE_REASON_MAX_LENGTH,
    description:
      'Why; trimmed, required and not blank (400 proforma-move-reason-required)',
    example: 'اشتباه در ثبت',
  })
  reason?: string | null;
}
