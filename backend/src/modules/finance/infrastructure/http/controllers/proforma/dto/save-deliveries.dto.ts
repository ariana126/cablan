import { PROFORMA_MOVE_REASON_MAX_LENGTH } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import type { Delivery } from '@finance/domain/value/delivery-schedule';
import { DELIVERY_NOTE_MAX_LENGTH } from '@finance/domain/value/delivery-schedule';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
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
import { MAX_DELIVERY_NUMBER } from './save-settlement-terms.dto';
import {
  EXPECTED_VERSION_DESCRIPTION,
  SETTLEMENT_REASON_PROPERTY,
  trimmed,
  whenReasonGiven,
} from './settlement-reason';

/** One delivery of the schedule. */
export class DeliveryDto {
  @IsDefined()
  @IsInt()
  @Min(1)
  @Max(MAX_DELIVERY_NUMBER)
  @ApiProperty({
    description:
      'Unique in the schedule; a new delivery takes the largest + 1, and numbers never shift',
    example: 1,
  })
  number: number;

  @ValidateIf((_, value) => value !== null)
  @IsCalendarDate()
  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'null while «نامشخص»',
    example: '2026-12-26',
  })
  date: string | null;

  @Transform(trimmed)
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(DELIVERY_NOTE_MAX_LENGTH)
  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: DELIVERY_NOTE_MAX_LENGTH,
    description: 'Trimmed; blank is null',
    example: 'مرحله اول',
  })
  note: string | null;

  /** The domain's delivery, from a body that passed validation. */
  toDelivery(): Delivery {
    return {
      number: this.number,
      date: this.date === null ? null : CalendarDate.fromString(this.date),
      note: this.note ?? null,
    };
  }
}

/** A save of a pro-forma's delivery schedule: the whole schedule, possibly empty. */
export class SaveDeliveriesDto {
  @IsDefined()
  @IsInt()
  @Min(0)
  @ApiProperty({ description: EXPECTED_VERSION_DESCRIPTION, example: 1 })
  expectedVersion: number;

  @Transform(trimmed)
  @ValidateIf(whenReasonGiven)
  @IsString()
  @MaxLength(PROFORMA_MOVE_REASON_MAX_LENGTH)
  @ApiPropertyOptional(SETTLEMENT_REASON_PROPERTY)
  reason?: string | null;

  @IsArray()
  @ArrayUnique((delivery: { number?: unknown } | null) => delivery?.number, {
    message: 'deliveries must not repeat a delivery number',
  })
  @ValidateNested({ each: true })
  @Type(() => DeliveryDto)
  @ApiProperty({
    type: DeliveryDto,
    isArray: true,
    description: 'Every delivery of the schedule; [] for none',
  })
  deliveries: DeliveryDto[];
}
