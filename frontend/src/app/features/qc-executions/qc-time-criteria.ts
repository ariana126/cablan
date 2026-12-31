import { endOfMinute } from 'date-fns';

import { AppQcDashboardRange } from '../../core/qc/qc-executions-gateway';
import { AppTimeFilter, timeFilterCriteria } from '../../ui/time-filter-dialog/time-filter';

/**
 * «بازه زمانی» as the QC reads take it. Their `to` is inclusive and a time is picked to the minute, so
 * the last minute is sent whole: a record made at 23:59:30 is in a range that ends at 23:59.
 */
export function qcTimeCriteria(
  filter: AppTimeFilter | undefined,
): ReturnType<typeof timeFilterCriteria> {
  const criteria = timeFilterCriteria(filter);
  return criteria.to === undefined
    ? criteria
    : { ...criteria, to: endOfMinute(new Date(criteria.to)).toISOString() };
}

/** The same for the dashboard, whose dialog refuses a range with one bound. */
export function dashboardRangeOf(
  filter: AppTimeFilter | undefined,
): AppQcDashboardRange | undefined {
  const { shifts, from, to } = qcTimeCriteria(filter);
  if (shifts !== undefined) {
    return { shifts };
  }
  return from !== undefined && to !== undefined ? { from, to } : undefined;
}
