// The inspection monitoring dashboard (issue #145), as the pinned contract
// names it (docs/superpowers/plans/2026-12-06-inspection-monitoring-dashboard.md).
// Instants are ISO strings, durations whole minutes.

export interface QcDashboardSummaryReadModel {
  readonly equipmentWithVisitsCount: number;
  readonly visitCount: number;
  /** Records. */
  readonly activityCount: number;
  readonly inspectorCount: number;
}

export interface QcDashboardActivityReadModel {
  readonly activityId: string;
  readonly activityName: string;
  readonly count: number;
  readonly lastPerformedAt: string | null;
  readonly averageIntervalMinutes: number | null;
  readonly maxIntervalMinutes: number | null;
}

export interface QcDashboardEquipmentReadModel {
  readonly equipmentId: string;
  readonly equipmentName: string;
  readonly retired: boolean;
  readonly visitCount: number;
  readonly activityCount: number;
  readonly lastVisitAt: string | null;
  readonly lastInspectorName: string | null;
  readonly minutesSinceLastVisit: number | null;
  readonly averageIntervalMinutes: number | null;
  readonly maxIntervalMinutes: number | null;
  /** By name. */
  readonly activities: QcDashboardActivityReadModel[];
}

export interface QcDashboardInspectorReadModel {
  readonly performedById: string;
  readonly performedByName: string;
  readonly equipmentCount: number;
  readonly visitCount: number;
  readonly activityCount: number;
  readonly firstVisitAt: string;
  readonly lastVisitAt: string;
}

export interface QcDashboardVisitExecutionReadModel {
  readonly executionId: string;
  readonly activityId: string;
  readonly activityName: string;
  readonly notes: string | null;
}

export interface QcDashboardVisitReadModel {
  readonly visitId: string;
  readonly equipmentId: string;
  readonly equipmentName: string;
  readonly performedById: string;
  readonly performedByName: string;
  readonly performedAt: string;
  readonly trackingNumber: string;
  readonly minutesSincePreviousVisit: number | null;
  /** By activity name. */
  readonly executions: QcDashboardVisitExecutionReadModel[];
}

export interface QcDashboardIssueReadModel {
  readonly executionId: string;
  readonly equipmentId: string;
  readonly equipmentName: string;
  readonly activityId: string;
  readonly activityName: string;
  readonly performedById: string;
  readonly performedByName: string;
  readonly performedAt: string;
  readonly trackingNumber: string;
  readonly notes: string;
}

export interface QcDashboardReadModel {
  readonly from: string;
  readonly to: string;
  readonly summary: QcDashboardSummaryReadModel;
  /** Last visit newest first, then those without a visit by name. */
  readonly equipment: QcDashboardEquipmentReadModel[];
  /** Last visit newest first. */
  readonly inspectors: QcDashboardInspectorReadModel[];
  /** Newest first. */
  readonly visits: QcDashboardVisitReadModel[];
  /** The records that found an issue, newest first. */
  readonly issues: QcDashboardIssueReadModel[];
}
