import { ListReceiptTriageQuery } from '@finance/application/queries/list-receipt-triage/list-receipt-triage.query';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import {
  RECEIPT_STATES,
  type ReceiptState,
} from '@finance/domain/value/triage-decision';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDefined,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

import { IsCalendarDate } from '../../../is-calendar-date.validator';

const STATE_FILTERS = [...RECEIPT_STATES, 'all'] as const;

/** `?state=` and `?date=` of the receipt triage. */
export class ReceiptTriageQueryDto {
  @IsOptional()
  @IsIn(STATE_FILTERS)
  @ApiPropertyOptional({
    enum: [...STATE_FILTERS],
    default: 'pending',
    description: 'Only the receipts in this state; all for every one',
  })
  state?: ReceiptState | 'all';

  @IsOptional()
  @IsCalendarDate()
  @ApiPropertyOptional({
    format: 'date',
    description:
      'Only the receipts of this day (YYYY-MM-DD); absent for any day',
    example: '2026-12-17',
  })
  date?: string;

  asQuery(): ListReceiptTriageQuery {
    return new ListReceiptTriageQuery(
      this.state ?? 'pending',
      this.date === undefined ? null : CalendarDate.fromString(this.date),
    );
  }
}

/** `?detailCode=&receipt=` of one receipt's history. */
export class ReceiptTriageHistoryQueryDto {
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
}
