import { wholeMinutesBetween } from './value/qc-interval';
import { QcResult } from './value/qc-result';
import { QcSelection } from './value/qc-selection.vo';

/**
 * One QC record the inspection monitoring dashboard reads (issue #145): the
 * equipment's and activity's current names, the performer's name as
 * recorded, what its check found, and the submission it was sent in (issue
 * #132), `null` for a record made on its own.
 */
export interface QcDashboardRecord {
  readonly id: string;
  readonly submissionId: string | null;
  readonly equipmentId: string;
  readonly equipmentName: string;
  readonly activityId: string;
  readonly activityName: string;
  readonly performedById: string;
  readonly performedByName: string;
  readonly performedAt: Date;
  readonly trackingNumber: string;
  readonly result: QcResult;
  readonly notes: string | null;
}

/** A piece of equipment as it stands now, with the QC activities assigned to it. */
export interface QcDashboardEquipment {
  readonly id: string;
  readonly name: string;
  readonly retired: boolean;
  readonly assignedActivities: readonly {
    readonly id: string;
    readonly name: string;
  }[];
}

/**
 * What the dashboard covers: its selection of time, and the two
 * filters that also decide which equipment is listed without a visit.
 */
export interface QcDashboardScope {
  readonly selection: QcSelection;
  readonly equipmentId: string | null;
  readonly activityId: string | null;
}

export interface QcDashboardSummary {
  readonly equipmentWithVisitsCount: number;
  readonly visitCount: number;
  /** Records. */
  readonly activityCount: number;
  readonly inspectorCount: number;
}

/** Whole minutes; both `null` with fewer than two moments to measure between. */
interface Intervals {
  readonly averageIntervalMinutes: number | null;
  readonly maxIntervalMinutes: number | null;
}

export interface QcActivityMonitoring extends Intervals {
  readonly activityId: string;
  readonly activityName: string;
  readonly count: number;
  readonly lastPerformedAt: Date | null;
}

export interface QcEquipmentMonitoring extends Intervals {
  readonly equipmentId: string;
  readonly equipmentName: string;
  readonly retired: boolean;
  readonly visitCount: number;
  readonly activityCount: number;
  readonly lastVisitAt: Date | null;
  readonly lastInspectorName: string | null;
  /** From the last visit to the end of the selection. */
  readonly minutesSinceLastVisit: number | null;
  /** Assigned now and recorded in the range; only the filtered one with an activity filter. */
  readonly activities: readonly QcActivityMonitoring[];
}

export interface QcInspectorMonitoring {
  readonly performedById: string;
  /** As in their latest record in the range. */
  readonly performedByName: string;
  readonly equipmentCount: number;
  readonly visitCount: number;
  readonly activityCount: number;
  readonly firstVisitAt: Date;
  readonly lastVisitAt: Date;
}

export interface QcVisitExecution {
  readonly executionId: string;
  readonly activityId: string;
  readonly activityName: string;
  readonly notes: string | null;
}

export interface QcVisit {
  /** The submission id, or the record's own id when it was made on its own. */
  readonly visitId: string;
  readonly equipmentId: string;
  readonly equipmentName: string;
  readonly performedById: string;
  readonly performedByName: string;
  /** Its earliest record. */
  readonly performedAt: Date;
  readonly trackingNumber: string;
  /** Since the previous visit of the same equipment in the same stretch. */
  readonly minutesSincePreviousVisit: number | null;
  /** Since the same inspector's previous visit, on any equipment, in the same stretch. */
  readonly minutesSinceInspectorsPreviousVisit: number | null;
  readonly executions: readonly QcVisitExecution[];
}

/** A record whose check found an issue, with the notes describing it. */
export interface QcReportedIssue {
  readonly executionId: string;
  readonly equipmentId: string;
  readonly equipmentName: string;
  readonly activityId: string;
  readonly activityName: string;
  readonly performedById: string;
  readonly performedByName: string;
  readonly performedAt: Date;
  readonly trackingNumber: string;
  readonly notes: string;
}

export interface QcDashboardFigures {
  readonly summary: QcDashboardSummary;
  /** Catalog order — the handler orders them. */
  readonly equipment: readonly QcEquipmentMonitoring[];
  /** Unordered — the handler orders them (last visit, newest first). */
  readonly inspectors: readonly QcInspectorMonitoring[];
  /** Newest first. */
  readonly visits: readonly QcVisit[];
  /** Newest first; of one instant, the one made later first. */
  readonly issues: readonly QcReportedIssue[];
}

/**
 * The inspection monitoring dashboard's arithmetic (issue #145), over the
 * records every filter already admitted. Nothing is stored: a visit is the
 * records sharing a submission, or a record made on its own, and every
 * figure is read from the visits and records inside the selection's stretches.
 *
 * It clips `records` to the stretches itself, although the reader already
 * filtered them: the figures are measured against the selection
 * (`minutesSinceLastVisit`, the stretches), so it is this function's input
 * either way, and owning the clip keeps it whole on its own — a record outside
 * never counts, whoever forgot to filter it.
 *
 * A visit is its **surviving** records, placed at the earliest of them. The
 * records of one submission normally share one instant, but a resend that
 * adds an activity stamps it when it is resent, minutes later — so a range
 * boundary can split a submission, and only the part inside counts, placed
 * at its own earliest record. One lying in two stretches is still one visit.
 *
 * Filter first, then compute: intervals are measured between consecutive
 * surviving visits (or records, per activity) of one piece of equipment
 * inside one stretch, never across two, and pooled over the stretches;
 * the average is taken on the exact gaps and rounded to the minute once,
 * the longest gap is whole minutes, floored; no gap → `null`.
 *
 * Listed equipment: in service with an activity assigned now — narrowed by
 * the equipment filter and, with an activity filter, to those it is
 * assigned to — plus any equipment, retired or unassigned included, with a
 * visit in the range. `catalog` is every piece of equipment (records name
 * equipment by foreign key, so each is in it).
 */
export function qcDashboardOf(
  scope: QcDashboardScope,
  catalog: readonly QcDashboardEquipment[],
  records: readonly QcDashboardRecord[],
): QcDashboardFigures {
  const surviving = records
    .filter((record) => scope.selection.stretchOf(record.performedAt) !== null)
    .toSorted(
      (left, right) => left.performedAt.getTime() - right.performedAt.getTime(),
    );
  const chronological = visitsOf(scope.selection, surviving);
  const equipment = listedEquipment(scope, catalog, surviving).map((listed) =>
    equipmentMonitoring(scope, listed, chronological, surviving),
  );
  return {
    summary: {
      equipmentWithVisitsCount: new Set(
        chronological.map((each) => each.equipmentId),
      ).size,
      visitCount: chronological.length,
      activityCount: surviving.length,
      inspectorCount: new Set(surviving.map((each) => each.performedById)).size,
    },
    equipment,
    inspectors: inspectorsOf(chronological, surviving),
    visits: chronological.toReversed(),
    issues: issuesOf(surviving),
  };
}

/**
 * The issues among `records` (oldest first, those of one instant in the order
 * made), newest first. Picked record by record, never by visit: with an
 * activity filter only that activity's issues are among the records.
 */
function issuesOf(records: readonly QcDashboardRecord[]): QcReportedIssue[] {
  return records
    .filter((record) => record.result === 'issue')
    .toReversed()
    .map((record) => reportedIssueOf(record));
}

function reportedIssueOf(record: QcDashboardRecord): QcReportedIssue {
  // `QcExecution.record` requires them, though the column is nullable: a row
  // without is broken, and is not to be shown as an empty description.
  if (record.notes === null) {
    throw new Error(`QC record ${record.id} is an issue without notes`);
  }
  return {
    executionId: record.id,
    equipmentId: record.equipmentId,
    equipmentName: record.equipmentName,
    activityId: record.activityId,
    activityName: record.activityName,
    performedById: record.performedById,
    performedByName: record.performedByName,
    performedAt: record.performedAt,
    trackingNumber: record.trackingNumber,
    notes: record.notes,
  };
}

/** The visits of `records` (oldest first), oldest first. */
function visitsOf(
  selection: QcSelection,
  records: readonly QcDashboardRecord[],
): QcVisit[] {
  const grouped = new Map<string, QcDashboardRecord[]>();
  for (const record of records) {
    const visitId = record.submissionId ?? record.id;
    grouped.set(visitId, [...(grouped.get(visitId) ?? []), record]);
  }
  const lastOfEquipment = new Map<string, Date>();
  const lastOfInspector = new Map<string, Date>();
  return [...grouped.entries()].map(([visitId, held]) => {
    const [first] = held;
    const previous = lastOfEquipment.get(first.equipmentId);
    lastOfEquipment.set(first.equipmentId, first.performedAt);
    const inspectorsPrevious = lastOfInspector.get(first.performedById);
    lastOfInspector.set(first.performedById, first.performedAt);
    return {
      visitId,
      equipmentId: first.equipmentId,
      equipmentName: first.equipmentName,
      performedById: first.performedById,
      performedByName: first.performedByName,
      performedAt: first.performedAt,
      trackingNumber: first.trackingNumber,
      minutesSincePreviousVisit: minutesInOneStretch(
        selection,
        previous,
        first.performedAt,
      ),
      minutesSinceInspectorsPreviousVisit: minutesInOneStretch(
        selection,
        inspectorsPrevious,
        first.performedAt,
      ),
      executions: held.map((record) => ({
        executionId: record.id,
        activityId: record.activityId,
        activityName: record.activityName,
        notes: record.notes,
      })),
    };
  });
}

function listedEquipment(
  scope: QcDashboardScope,
  catalog: readonly QcDashboardEquipment[],
  surviving: readonly QcDashboardRecord[],
): QcDashboardEquipment[] {
  const visited = new Set(surviving.map((record) => record.equipmentId));
  return catalog.filter(
    (candidate) =>
      visited.has(candidate.id) ||
      (!candidate.retired &&
        candidate.assignedActivities.length > 0 &&
        (!scope.equipmentId || scope.equipmentId === candidate.id) &&
        (!scope.activityId ||
          candidate.assignedActivities.some(
            (activity) => activity.id === scope.activityId,
          ))),
  );
}

function equipmentMonitoring(
  scope: QcDashboardScope,
  equipment: QcDashboardEquipment,
  chronological: readonly QcVisit[],
  surviving: readonly QcDashboardRecord[],
): QcEquipmentMonitoring {
  const visits = chronological.filter(
    (each) => each.equipmentId === equipment.id,
  );
  const records = surviving.filter(
    (record) => record.equipmentId === equipment.id,
  );
  const last = visits.at(-1);
  return {
    equipmentId: equipment.id,
    equipmentName: equipment.name,
    retired: equipment.retired,
    visitCount: visits.length,
    activityCount: records.length,
    lastVisitAt: last?.performedAt ?? null,
    lastInspectorName: last?.performedByName ?? null,
    minutesSinceLastVisit: last
      ? wholeMinutesBetween(last.performedAt, scope.selection.to)
      : null,
    ...intervalsBetween(
      scope.selection,
      visits.map((each) => each.performedAt),
    ),
    activities: activitiesOf(scope, equipment, records),
  };
}

function activitiesOf(
  scope: QcDashboardScope,
  equipment: QcDashboardEquipment,
  records: readonly QcDashboardRecord[],
): QcActivityMonitoring[] {
  const names = new Map<string, string>();
  for (const activity of equipment.assignedActivities) {
    names.set(activity.id, activity.name);
  }
  for (const record of records) {
    names.set(record.activityId, record.activityName);
  }
  return [...names.entries()]
    .filter(
      ([activityId]) => !scope.activityId || scope.activityId === activityId,
    )
    .map(([activityId, activityName]) => {
      const performed = records
        .filter((record) => record.activityId === activityId)
        .map((record) => record.performedAt);
      return {
        activityId,
        activityName,
        count: performed.length,
        lastPerformedAt: performed.at(-1) ?? null,
        ...intervalsBetween(scope.selection, performed),
      };
    });
}

function inspectorsOf(
  chronological: readonly QcVisit[],
  surviving: readonly QcDashboardRecord[],
): QcInspectorMonitoring[] {
  const performerIds = [
    ...new Set(surviving.map((each) => each.performedById)),
  ];
  return performerIds.map((performedById) => {
    const visits = chronological.filter(
      (each) => each.performedById === performedById,
    );
    const records = surviving.filter(
      (record) => record.performedById === performedById,
    );
    return {
      performedById,
      performedByName: records.at(-1)!.performedByName,
      equipmentCount: new Set(visits.map((each) => each.equipmentId)).size,
      visitCount: visits.length,
      activityCount: records.length,
      firstVisitAt: visits[0].performedAt,
      lastVisitAt: visits.at(-1)!.performedAt,
    };
  });
}

function inOneStretch(
  selection: QcSelection,
  earlier: Date,
  later: Date,
): boolean {
  const stretch = selection.stretchOf(earlier);
  return stretch !== null && stretch === selection.stretchOf(later);
}

/** Whole minutes; `null` with no `earlier`, or one in another stretch. */
function minutesInOneStretch(
  selection: QcSelection,
  earlier: Date | undefined,
  later: Date,
): number | null {
  return earlier && inOneStretch(selection, earlier, later)
    ? wholeMinutesBetween(earlier, later)
    : null;
}

const MILLISECONDS_PER_MINUTE = 60_000;

/**
 * Between consecutive moments of one stretch, `moments` oldest first: the
 * average of the exact gaps rounded to the minute once, the longest in whole
 * minutes, floored (as every other duration here).
 */
function intervalsBetween(
  selection: QcSelection,
  moments: readonly Date[],
): Intervals {
  const gaps = moments.slice(1).flatMap((moment, index) => {
    const previous = moments[index];
    return inOneStretch(selection, previous, moment)
      ? [moment.getTime() - previous.getTime()]
      : [];
  });
  if (gaps.length === 0) {
    return { averageIntervalMinutes: null, maxIntervalMinutes: null };
  }
  const total = gaps.reduce((sum, gap) => sum + gap, 0);
  return {
    averageIntervalMinutes: Math.round(
      total / gaps.length / MILLISECONDS_PER_MINUTE,
    ),
    maxIntervalMinutes: Math.floor(Math.max(...gaps) / MILLISECONDS_PER_MINUTE),
  };
}
