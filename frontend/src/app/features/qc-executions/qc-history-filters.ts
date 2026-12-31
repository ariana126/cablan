import { AppQcExecutionFilters } from '../../core/qc/qc-executions-gateway';
import { AppTimeFilter } from '../../ui/time-filter-dialog/time-filter';
import { qcTimeCriteria } from './qc-time-criteria';

/** What the QC records' filters hold (issue #119). `''` is «همه» for the three pickers. */
export interface QcHistoryFilter {
  readonly timeFilter: AppTimeFilter | undefined;
  readonly equipmentId: string;
  readonly activityId: string;
  readonly performedById: string;
  readonly trackingNumber: string;
}

export const NO_QC_HISTORY_FILTER: QcHistoryFilter = {
  timeFilter: undefined,
  equipmentId: '',
  activityId: '',
  performedById: '',
  trackingNumber: '',
};

/** The filters as the API takes them, every blank one left off. */
export function toQcExecutionFilters({
  timeFilter,
  trackingNumber,
  ...ids
}: QcHistoryFilter): AppQcExecutionFilters {
  const entries = Object.entries({
    ...qcTimeCriteria(timeFilter),
    ...ids,
    trackingNumber: trackingNumber.trim(),
  });
  return Object.fromEntries(
    entries.filter(([, value]) => value !== undefined && value !== ''),
  ) as AppQcExecutionFilters;
}
