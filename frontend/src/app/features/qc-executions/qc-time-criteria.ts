import { AppQcDashboardRange } from '../../core/qc/qc-executions-gateway';
import { AppTimeFilter, inclusiveTimeCriteria } from '../../ui/time-filter-dialog/time-filter';

/** «بازه زمانی» as the QC dashboard takes it; its dialog refuses a range with one bound. */
export function dashboardRangeOf(
  filter: AppTimeFilter | undefined,
): AppQcDashboardRange | undefined {
  const { shifts, from, to } = inclusiveTimeCriteria(filter);
  if (shifts !== undefined) {
    return { shifts };
  }
  return from !== undefined && to !== undefined ? { from, to } : undefined;
}
