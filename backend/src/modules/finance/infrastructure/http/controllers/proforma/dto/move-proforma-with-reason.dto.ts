import { PROFORMA_MOVE_REASON_MAX_LENGTH } from '@finance/domain/proforma-status.aggregate';
import type { ProformaStatusName } from '@finance/domain/value/proforma-status-name';
import { PROFORMA_STATUS_NAMES } from '@finance/domain/value/proforma-status-name';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDefined,
  IsEnum,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

function trimmed({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

/** Validate the reason only when one is sent: absent is the domain's call. */
function whenGiven(dto: { readonly reason?: unknown }): boolean {
  return dto.reason !== undefined && dto.reason !== null;
}

/**
 * A step back, void, close or reopen. `reason` is not validated as present
 * here, on purpose: missing or blank is the domain's 400 `proforma-move-reason-required`,
 * which comes after the status checks (the contract's order), not a
 * `validation-error`.
 */
export class MoveProformaWithReasonDto {
  @IsDefined()
  @IsEnum(PROFORMA_STATUS_NAMES)
  @ApiProperty({
    enum: [...PROFORMA_STATUS_NAMES],
    description:
      'The status the user saw; a different current status is 409 proforma-status-changed',
    example: 'approved',
  })
  expectedStatus: ProformaStatusName;

  @Transform(trimmed)
  @ValidateIf(whenGiven)
  @IsString()
  @MaxLength(PROFORMA_MOVE_REASON_MAX_LENGTH)
  @ApiProperty({
    type: String,
    maxLength: PROFORMA_MOVE_REASON_MAX_LENGTH,
    description:
      'Why; trimmed, required and not blank (400 proforma-move-reason-required), at most 500 characters',
    example: 'مشتری انصراف داد',
  })
  // Documented as required — it is — though a missing (or null) one skips
  // validation (`whenGiven`) and reaches the domain's refusal, after the
  // status checks; the controller reads it as `reason ?? null`.
  reason: string;
}
