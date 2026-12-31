import { ShiftPreset, ShiftRef } from '@framework/application';
import { Identity } from '@framework/domain';

/**
 * What the dashboard is asked for, each `null` when not: at most one of a
 * `preset`, some `shifts` or both `from` and `to`; none of them is the
 * previous day's shifts. `shifts: []` matches nothing. The filters are the QC
 * records' own.
 */
export interface QcDashboardCriteria {
  readonly preset: ShiftPreset | null;
  readonly shifts: ShiftRef[] | null;
  readonly from: Date | null;
  readonly to: Date | null;
  readonly equipmentId: Identity | null;
  readonly activityId: Identity | null;
  readonly performedById: Identity | null;
  readonly trackingNumber: string | null;
}

/** «پایش بازرسی حین تولید» (issue #145): visits, intervals and inspectors over a selection of time. */
export class GetQcDashboardQuery {
  constructor(public readonly criteria: QcDashboardCriteria) {}
}
