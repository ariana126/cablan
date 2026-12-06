import { Identity } from '@framework/domain';
import { QcDashboardRangeRequest } from '@maintenance/domain/value/qc-dashboard-range.vo';

/**
 * The dashboard's range and filters as asked for, each `null` when not:
 * either a `period` (up to now) or both `from` and `to`; neither is the
 * last 24 hours. The filters are `GET /qc-executions`' own.
 */
export interface QcDashboardCriteria extends QcDashboardRangeRequest {
  readonly equipmentId: Identity | null;
  readonly activityId: Identity | null;
  readonly performedById: Identity | null;
  readonly trackingNumber: string | null;
}

/** «پایش بازرسی حین تولید» (issue #145): visits, intervals and inspectors over a range. */
export class GetQcDashboardQuery {
  constructor(public readonly criteria: QcDashboardCriteria) {}
}
