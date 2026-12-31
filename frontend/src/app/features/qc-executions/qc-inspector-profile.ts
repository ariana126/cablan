import { AppQcDashboardVisit } from '../../core/qc/qc-executions-gateway';

export interface InspectorEquipment {
  readonly equipmentId: string;
  readonly equipmentName: string;
  readonly visitCount: number;
  readonly activityCount: number;
  readonly lastVisitAt: string;
}

export interface InspectorActivity {
  readonly activityId: string;
  readonly activityName: string;
  readonly count: number;
}

/** What one inspector did in the range, under the same filters as the dashboard. */
export interface InspectorProfile {
  /** Newest first. */
  readonly visits: readonly AppQcDashboardVisit[];
  /** Most visited first. */
  readonly equipment: readonly InspectorEquipment[];
  /** Most recorded first. */
  readonly activities: readonly InspectorActivity[];
  /** Each once, newest first. */
  readonly trackingNumbers: readonly string[];
}

const byCountThenName = <T extends { readonly name: string; readonly count: number }>(
  a: T,
  b: T,
): number => b.count - a.count || a.name.localeCompare(b.name, 'fa');

/**
 * An inspector's profile for their details dialog (issue #145), derived in the browser from the
 * dashboard's `visits` (newest first) — the API answers per-inspector totals only. The gaps are not:
 * each visit carries its own.
 */
export function inspectorProfile(
  visits: readonly AppQcDashboardVisit[],
  performedById: string,
): InspectorProfile {
  const own = visits.filter((visit) => visit.performedById === performedById);

  const equipment = new Map<string, InspectorEquipment>();
  const activities = new Map<string, InspectorActivity>();
  for (const visit of own) {
    const seen = equipment.get(visit.equipmentId);
    equipment.set(visit.equipmentId, {
      equipmentId: visit.equipmentId,
      equipmentName: seen?.equipmentName ?? visit.equipmentName,
      visitCount: (seen?.visitCount ?? 0) + 1,
      activityCount: (seen?.activityCount ?? 0) + visit.executions.length,
      lastVisitAt: seen?.lastVisitAt ?? visit.performedAt,
    });
    for (const execution of visit.executions) {
      const counted = activities.get(execution.activityId);
      activities.set(execution.activityId, {
        activityId: execution.activityId,
        activityName: counted?.activityName ?? execution.activityName,
        count: (counted?.count ?? 0) + 1,
      });
    }
  }

  return {
    visits: own,
    equipment: [...equipment.values()]
      .map((row) => ({ row, name: row.equipmentName, count: row.visitCount }))
      .sort(byCountThenName)
      .map(({ row }) => row),
    activities: [...activities.values()]
      .map((row) => ({ row, name: row.activityName, count: row.count }))
      .sort(byCountThenName)
      .map(({ row }) => row),
    trackingNumbers: [...new Set(own.map((visit) => visit.trackingNumber))],
  };
}
