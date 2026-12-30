import { Clock } from '@framework/domain';
import { byPersianName } from '@maintenance/application/service/persian-order';
import { QcAssignmentReader } from '@maintenance/application/service/qc-assignment-reader';
import { QcExecutionFilter } from '@maintenance/application/service/qc-execution-filter';
import { QcExecutionReader } from '@maintenance/application/service/qc-execution-reader';
import {
  QcActivityMonitoring,
  qcDashboardOf,
  QcEquipmentMonitoring,
  QcInspectorMonitoring,
  QcReportedIssue,
  QcVisit,
} from '@maintenance/domain/qc-dashboard';
import { QcDashboardRange } from '@maintenance/domain/value/qc-dashboard-range.vo';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { GetQcDashboardQuery } from './get-qc-dashboard.query';
import {
  QcDashboardActivityReadModel,
  QcDashboardEquipmentReadModel,
  QcDashboardInspectorReadModel,
  QcDashboardIssueReadModel,
  QcDashboardReadModel,
  QcDashboardVisitReadModel,
} from './qc-dashboard.read-model';

/**
 * The inspection monitoring dashboard (issue #145). It asks
 * `QcDashboardRange` for the range — a period ends at the clock's now —, reads the records every filter admits
 * and the equipment with its assignments, and leaves every figure to the
 * domain's `qcDashboardOf`; then it orders what has a name.
 */
@QueryHandler(GetQcDashboardQuery)
export class GetQcDashboardHandler implements IQueryHandler<GetQcDashboardQuery> {
  constructor(
    private readonly clock: Clock,
    private readonly executions: QcExecutionReader,
    private readonly assignments: QcAssignmentReader,
  ) {}

  async execute(query: GetQcDashboardQuery): Promise<QcDashboardReadModel> {
    const { from, to } = QcDashboardRange.asked(
      query.criteria,
      this.clock.now(),
    );
    const filter = QcExecutionFilter.of({ ...query.criteria, from, to });
    const records = await this.executions.visitRecords(filter);
    const catalog = await this.assignments.assignments();

    const figures = qcDashboardOf(
      {
        from,
        to,
        equipmentId: filter.equipmentId?.asString() ?? null,
        activityId: filter.activityId?.asString() ?? null,
      },
      catalog,
      records,
    );

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      summary: figures.summary,
      equipment: figures.equipment
        .toSorted(byLastVisitThenName)
        .map((each) => equipmentReadModel(each)),
      inspectors: figures.inspectors
        .toSorted(
          (left, right) =>
            right.lastVisitAt.getTime() - left.lastVisitAt.getTime() ||
            byPersianName(left.performedByName, right.performedByName),
        )
        .map((each) => inspectorReadModel(each)),
      visits: figures.visits.map((each) => visitReadModel(each)),
      issues: figures.issues.map((each) => issueReadModel(each)),
    };
  }
}

function byLastVisitThenName(
  left: QcEquipmentMonitoring,
  right: QcEquipmentMonitoring,
): number {
  const leftAt = left.lastVisitAt?.getTime() ?? null;
  const rightAt = right.lastVisitAt?.getTime() ?? null;
  if (leftAt !== null && rightAt !== null && leftAt !== rightAt) {
    return rightAt - leftAt;
  }
  if (leftAt === null && rightAt !== null) return 1;
  if (leftAt !== null && rightAt === null) return -1;
  return byPersianName(left.equipmentName, right.equipmentName);
}

function iso(instant: Date | null): string | null {
  return instant?.toISOString() ?? null;
}

function equipmentReadModel(
  equipment: QcEquipmentMonitoring,
): QcDashboardEquipmentReadModel {
  return {
    equipmentId: equipment.equipmentId,
    equipmentName: equipment.equipmentName,
    retired: equipment.retired,
    visitCount: equipment.visitCount,
    activityCount: equipment.activityCount,
    lastVisitAt: iso(equipment.lastVisitAt),
    lastInspectorName: equipment.lastInspectorName,
    minutesSinceLastVisit: equipment.minutesSinceLastVisit,
    averageIntervalMinutes: equipment.averageIntervalMinutes,
    maxIntervalMinutes: equipment.maxIntervalMinutes,
    activities: equipment.activities
      .toSorted((left, right) =>
        byPersianName(left.activityName, right.activityName),
      )
      .map((each) => activityReadModel(each)),
  };
}

function activityReadModel(
  activity: QcActivityMonitoring,
): QcDashboardActivityReadModel {
  return {
    activityId: activity.activityId,
    activityName: activity.activityName,
    count: activity.count,
    lastPerformedAt: iso(activity.lastPerformedAt),
    averageIntervalMinutes: activity.averageIntervalMinutes,
    maxIntervalMinutes: activity.maxIntervalMinutes,
  };
}

function inspectorReadModel(
  inspector: QcInspectorMonitoring,
): QcDashboardInspectorReadModel {
  return {
    performedById: inspector.performedById,
    performedByName: inspector.performedByName,
    equipmentCount: inspector.equipmentCount,
    visitCount: inspector.visitCount,
    activityCount: inspector.activityCount,
    firstVisitAt: inspector.firstVisitAt.toISOString(),
    lastVisitAt: inspector.lastVisitAt.toISOString(),
  };
}

function visitReadModel(visit: QcVisit): QcDashboardVisitReadModel {
  return {
    visitId: visit.visitId,
    equipmentId: visit.equipmentId,
    equipmentName: visit.equipmentName,
    performedById: visit.performedById,
    performedByName: visit.performedByName,
    performedAt: visit.performedAt.toISOString(),
    trackingNumber: visit.trackingNumber,
    minutesSincePreviousVisit: visit.minutesSincePreviousVisit,
    executions: visit.executions
      .toSorted((left, right) =>
        byPersianName(left.activityName, right.activityName),
      )
      .map((execution) => ({ ...execution })),
  };
}

function issueReadModel(issue: QcReportedIssue): QcDashboardIssueReadModel {
  return { ...issue, performedAt: issue.performedAt.toISOString() };
}
