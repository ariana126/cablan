import { QC_DASHBOARD_PERIODS } from '@maintenance/domain/value/qc-dashboard-range.vo';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';

import { QcExecutionQueryDto } from './qc-execution-query.dto';

/**
 * The inspection monitoring dashboard's range and filters (issue #145): the
 * QC records' own filters, plus `period`. Either `period` or both `from`
 * and `to`; none at all is `period=24h`. `period` with `from`/`to` is a 400
 * `validation-error` on `period`, one bound without the other on the
 * missing one, `from` after `to` on `from` — all three from the handler.
 */
export class QcDashboardQueryDto extends QcExecutionQueryDto {
  @Transform(({ value }: { value: unknown }) =>
    value === '' ? undefined : value,
  )
  @IsOptional()
  @IsIn(QC_DASHBOARD_PERIODS)
  @ApiPropertyOptional({
    enum: QC_DASHBOARD_PERIODS,
    description:
      'The last 24 hours, 7 days or 30 days up to now (the server’s clock). Not together with from/to; with neither, 24h',
  })
  period?: string;
}
