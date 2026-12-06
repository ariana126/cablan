import { ValueObject } from '@framework/domain';

import { InvalidQcDashboardRange } from '../exceptions/invalid-qc-dashboard-range.exception';

/**
 * The inspection monitoring dashboard's presets (issue #145): the last 24
 * hours, 7 days or 30 days up to now — plain durations, not Tehran calendar
 * days. They cross HTTP as these strings.
 */
export const QC_DASHBOARD_PERIODS = ['24h', '7d', '30d'] as const;

export type QcDashboardPeriod = (typeof QC_DASHBOARD_PERIODS)[number];

/** The default when no range at all is asked for. */
const DEFAULT_PERIOD: QcDashboardPeriod = '24h';

const HOUR = 60 * 60 * 1000;

const LENGTH: Record<QcDashboardPeriod, number> = {
  '24h': 24 * HOUR,
  '7d': 7 * 24 * HOUR,
  '30d': 30 * 24 * HOUR,
};

/** The range as a request asks for it, each part `null` when not given. */
export interface QcDashboardRangeRequest {
  readonly period: QcDashboardPeriod | null;
  readonly from: Date | null;
  readonly to: Date | null;
}

/**
 * The instants the dashboard reads, both inclusive: either a period ending
 * now, or both bounds as asked; nothing at all is the last 24 hours. A
 * period with a bound, one bound alone, and a start after the end are
 * refused (`InvalidQcDashboardRange`, naming the field at fault).
 */
export class QcDashboardRange extends ValueObject {
  private constructor(
    readonly from: Date,
    readonly to: Date,
  ) {
    super();
  }

  static asked(request: QcDashboardRangeRequest, now: Date): QcDashboardRange {
    const { period, from, to } = request;
    if (period && (from || to)) {
      throw InvalidQcDashboardRange.periodWithRange();
    }
    if (from && !to) throw InvalidQcDashboardRange.missing('to');
    if (to && !from) throw InvalidQcDashboardRange.missing('from');
    if (from && to) {
      if (from > to) throw InvalidQcDashboardRange.startingAfterEnd(from, to);
      return new QcDashboardRange(from, to);
    }
    return new QcDashboardRange(
      new Date(now.getTime() - LENGTH[period ?? DEFAULT_PERIOD]),
      now,
    );
  }
}
