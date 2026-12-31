import {
  ShiftCalendarReader,
  ShiftPreset,
  ShiftRef,
} from '@framework/application';
import { Clock } from '@framework/domain';
import { byPersianName } from '@maintenance/application/service/persian-order';
import { QcAssignmentReader } from '@maintenance/application/service/qc-assignment-reader';
import { QcExecutionFilter } from '@maintenance/application/service/qc-execution-filter';
import { QcExecutionReader } from '@maintenance/application/service/qc-execution-reader';
import { InvalidQcDashboardRange } from '@maintenance/domain/exceptions/invalid-qc-dashboard-range.exception';
import {
  QcActivityMonitoring,
  qcDashboardOf,
  QcEquipmentMonitoring,
  QcInspectorMonitoring,
  QcReportedIssue,
  QcVisit,
} from '@maintenance/domain/qc-dashboard';
import { QcSelection } from '@maintenance/domain/value/qc-selection.vo';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import {
  GetQcDashboardQuery,
  QcDashboardCriteria,
} from './get-qc-dashboard.query';
import {
  QcDashboardActivityReadModel,
  QcDashboardEquipmentReadModel,
  QcDashboardInspectorReadModel,
  QcDashboardIssueReadModel,
  QcDashboardReadModel,
  QcDashboardVisitReadModel,
} from './qc-dashboard.read-model';

/** What an answer covers: the selection, and how it was arrived at. */
interface Covered {
  readonly selection: QcSelection;
  readonly preset: ShiftPreset | null;
  readonly shifts: ShiftRef[] | null;
}

/** What nothing asked means, and the hours it falls back to without a shift program. */
const DEFAULT_PRESET: ShiftPreset = 'previous-day';
const FALLBACK_HOURS = 24;

/**
 * The inspection monitoring dashboard (issue #145). It turns what is asked
 * into a `QcSelection` — shifts and presets through the shift calendar —,
 * reads the records every filter admits inside it and the equipment with its
 * assignments, and leaves every figure to the domain's `qcDashboardOf`; then
 * it orders what has a name.
 */
@QueryHandler(GetQcDashboardQuery)
export class GetQcDashboardHandler implements IQueryHandler<GetQcDashboardQuery> {
  constructor(
    private readonly clock: Clock,
    private readonly executions: QcExecutionReader,
    private readonly assignments: QcAssignmentReader,
    private readonly calendar: ShiftCalendarReader,
  ) {}

  async execute(query: GetQcDashboardQuery): Promise<QcDashboardReadModel> {
    const { selection, preset, shifts } = await this.coveredBy(query.criteria);
    const filter = QcExecutionFilter.of({
      ...query.criteria,
      from: null,
      to: null,
      windows: selection.stretches,
    });
    const records = await this.executions.visitRecords(filter);
    const catalog = await this.assignments.assignments();

    const figures = qcDashboardOf(
      {
        selection,
        equipmentId: filter.equipmentId?.asString() ?? null,
        activityId: filter.activityId?.asString() ?? null,
      },
      catalog,
      records,
    );

    return {
      from: selection.from.toISOString(),
      to: selection.to.toISOString(),
      preset,
      shifts:
        shifts?.map((shift) => ({ date: shift.date, name: shift.name })) ??
        null,
      separateShifts: selection.separate,
      endsNow: selection.endsNow,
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

  private async coveredBy(criteria: QcDashboardCriteria): Promise<Covered> {
    const { preset, shifts, from, to } = criteria;
    if (preset && (shifts || from || to)) {
      throw InvalidQcDashboardRange.presetWithSelection();
    }
    if (shifts && (from || to)) {
      throw InvalidQcDashboardRange.shiftsWithRange();
    }
    if (from || to) {
      return { selection: rangeOf(from, to), preset: null, shifts: null };
    }
    const now = this.clock.now();
    if (shifts) return this.ofShifts(shifts, null, now);

    const asked = preset ?? DEFAULT_PRESET;
    const resolved = await this.calendar.recentShifts(asked);
    // Without a shift program there is no previous day to open on.
    if (!preset && resolved.length === 0) {
      return {
        selection: QcSelection.lastHours(FALLBACK_HOURS, now),
        preset: null,
        shifts: null,
      };
    }
    return this.ofShifts(resolved, asked, now);
  }

  private async ofShifts(
    shifts: ShiftRef[],
    preset: ShiftPreset | null,
    now: Date,
  ): Promise<Covered> {
    const windows = await this.calendar.windowsOf(shifts);
    return { selection: QcSelection.ofWindows(windows, now), preset, shifts };
  }
}

/** A free range, at least one of its bounds given. */
function rangeOf(from: Date | null, to: Date | null): QcSelection {
  if (!from) throw InvalidQcDashboardRange.missing('from');
  if (!to) throw InvalidQcDashboardRange.missing('to');
  if (from > to) throw InvalidQcDashboardRange.startingAfterEnd(from, to);
  return QcSelection.ofRange(from, to);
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
    minutesSinceInspectorsPreviousVisit:
      visit.minutesSinceInspectorsPreviousVisit,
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
