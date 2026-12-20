import type { ProformaStatusName } from '@finance/domain/value/proforma-status-name';
import { PROFORMA_STATUS_NAMES } from '@finance/domain/value/proforma-status-name';
import { IsCalendarDate } from '@finance/infrastructure/http/is-calendar-date.validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDefined, IsEnum, IsOptional } from 'class-validator';

export class ApproveProformaDto {
  @IsDefined()
  @IsEnum(PROFORMA_STATUS_NAMES)
  @ApiProperty({
    enum: [...PROFORMA_STATUS_NAMES],
    description:
      'The status the user saw; a different current status is 409 proforma-status-changed',
    example: 'awaiting',
  })
  expectedStatus: ProformaStatusName;

  @IsOptional()
  @IsCalendarDate()
  @ApiPropertyOptional({
    format: 'date',
    description: 'The day the customer accepted; absent = today in Tehran',
    example: '2026-12-18',
  })
  approvalDate?: string;
}
