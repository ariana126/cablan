import { SHIFT_PRESETS, type ShiftPreset } from '@framework/application';
import { blankAsMissing } from '@maintenance/infrastructure/http/blank-as-missing';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional } from 'class-validator';

import { QcExecutionSearchDto } from './qc-execution-search.dto';

/**
 * What the inspection monitoring dashboard is asked for: the QC records' own
 * filters, plus `preset`. At most one of `preset`, `shifts` and `from`/`to`;
 * none is `preset: previous-day`, or the last 24 hours where no shift program
 * covers now. Two of them, one bound without the other, and `from` after `to`
 * are each a 400 `validation-error` from the handler.
 */
export class QcDashboardRequestDto extends QcExecutionSearchDto {
  @Transform(blankAsMissing)
  @IsOptional()
  @IsEnum(SHIFT_PRESETS)
  @ApiPropertyOptional({
    enum: SHIFT_PRESETS,
    description:
      'The shifts it means now (the server’s clock). Not together with shifts or from/to; with none of them, previous-day',
  })
  preset?: ShiftPreset;
}
