import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import { QcExecutionsService } from '../../api/qc-executions/qc-executions.service';
import {
  QcDashboard,
  QcDashboardActivity,
  QcDashboardEquipment,
  QcDashboardInspector,
  QcDashboardIssue,
  QcDashboardVisit,
  QcDashboardVisitExecution,
  QcExecutionControllerDashboardParams,
  QcExecutionControllerHistory200CountsItem,
  QcExecutionControllerHistory200ExecutionsItem,
  QcExecutionControllerHistoryParams,
} from '../../api/model';
import { QcResult } from './qc-result';

/** One QC record, names current (a correction shows at once), newest first. */
export interface AppQcExecution {
  readonly id: string;
  readonly equipmentId: string;
  readonly equipmentName: string;
  readonly activityId: string;
  readonly activityName: string;
  readonly performedById: string;
  readonly performedByName: string;
  /** ISO instant. */
  readonly performedAt: string;
  readonly trackingNumber: string;
  readonly result: QcResult;
  readonly notes: string | null;
  /** The previous record of the same activity on the same equipment, over every record. */
  readonly previousPerformedAt: string | null;
  /** Whole minutes since it, `null` for the first record. */
  readonly intervalMinutes: number | null;
}

/** How many records one activity has on one equipment, under the filters. */
export interface AppQcExecutionCount {
  readonly equipmentId: string;
  readonly equipmentName: string;
  readonly activityId: string;
  readonly activityName: string;
  readonly count: number;
}

export interface AppQcExecutionHistory {
  readonly executions: readonly AppQcExecution[];
  readonly counts: readonly AppQcExecutionCount[];
}

/** Every filter optional and ANDed by the API; `from`/`to` are inclusive ISO instants. A blank
 * value (`''`, or a tracking number of spaces) is no filter. */
export interface AppQcExecutionFilters {
  readonly from?: string;
  readonly to?: string;
  readonly equipmentId?: string;
  readonly activityId?: string;
  readonly performedById?: string;
  readonly trackingNumber?: string;
}

export interface AppQcFilterOption {
  readonly id: string;
  readonly name: string;
}

export interface AppQcEquipmentFilterOption extends AppQcFilterOption {
  readonly retired: boolean;
}

export interface AppQcExecutionFilterOptions {
  readonly equipment: readonly AppQcEquipmentFilterOption[];
  readonly activities: readonly AppQcFilterOption[];
  readonly performers: readonly AppQcFilterOption[];
}

/** The dashboard's presets (issue #145): the last 24 hours, 7 or 30 days up to the server's now. */
export type AppQcDashboardPeriod = '24h' | '7d' | '30d';

/** A preset, sent as `period` so "now" is the server's; or a range of inclusive ISO instants. */
export type AppQcDashboardRange =
  { readonly period: AppQcDashboardPeriod } | { readonly from: string; readonly to: string };

/** The dashboard's filters; `''` (or a tracking number of spaces) is no filter. */
export interface AppQcDashboardQuery {
  readonly range: AppQcDashboardRange;
  readonly equipmentId: string;
  readonly activityId: string;
  readonly performedById: string;
  readonly trackingNumber: string;
}

export interface AppQcDashboardSummary {
  readonly equipmentWithVisitsCount: number;
  readonly visitCount: number;
  readonly activityCount: number;
  readonly inspectorCount: number;
}

/** One activity on one listed equipment; every duration whole minutes, `null` with < 2 records. */
export interface AppQcDashboardActivity {
  readonly activityId: string;
  readonly activityName: string;
  readonly count: number;
  readonly lastPerformedAt: string | null;
  readonly averageIntervalMinutes: number | null;
  readonly maxIntervalMinutes: number | null;
}

/** One listed equipment; `lastVisitAt` `null` is «بدون ثبت در این بازه», never a fault. */
export interface AppQcDashboardEquipment {
  readonly equipmentId: string;
  readonly equipmentName: string;
  readonly retired: boolean;
  readonly visitCount: number;
  readonly activityCount: number;
  readonly lastVisitAt: string | null;
  readonly lastInspectorName: string | null;
  /** From the last visit to the range's end. */
  readonly minutesSinceLastVisit: number | null;
  readonly averageIntervalMinutes: number | null;
  readonly maxIntervalMinutes: number | null;
  readonly activities: readonly AppQcDashboardActivity[];
}

export interface AppQcDashboardInspector {
  readonly performedById: string;
  readonly performedByName: string;
  readonly equipmentCount: number;
  readonly visitCount: number;
  readonly activityCount: number;
  readonly firstVisitAt: string;
  readonly lastVisitAt: string;
}

export interface AppQcDashboardVisitExecution {
  readonly executionId: string;
  readonly activityId: string;
  readonly activityName: string;
  readonly notes: string | null;
}

/** One visit: the records of one submission, or one record made on its own. */
export interface AppQcDashboardVisit {
  readonly visitId: string;
  readonly equipmentId: string;
  readonly equipmentName: string;
  readonly performedById: string;
  readonly performedByName: string;
  readonly performedAt: string;
  readonly trackingNumber: string;
  /** Since the previous visit of the same equipment in the range; `null` for the first. */
  readonly minutesSincePreviousVisit: number | null;
  readonly executions: readonly AppQcDashboardVisitExecution[];
}

/** A record marked «ایراد داشت», names current but the inspector's. */
export interface AppQcDashboardIssue {
  readonly executionId: string;
  readonly equipmentId: string;
  readonly equipmentName: string;
  readonly activityId: string;
  readonly activityName: string;
  readonly performedById: string;
  readonly performedByName: string;
  /** ISO instant. */
  readonly performedAt: string;
  readonly trackingNumber: string;
  readonly notes: string;
}

export interface AppQcDashboard {
  /** The applied range, ISO — for a preset, `to` is the server's now. */
  readonly from: string;
  readonly to: string;
  readonly summary: AppQcDashboardSummary;
  readonly equipment: readonly AppQcDashboardEquipment[];
  readonly inspectors: readonly AppQcDashboardInspector[];
  /** Newest first. */
  readonly visits: readonly AppQcDashboardVisit[];
  /** Newest first, as the API sends them. */
  readonly issues: readonly AppQcDashboardIssue[];
}

const toAppQcExecution = (item: QcExecutionControllerHistory200ExecutionsItem): AppQcExecution => ({
  id: item.id ?? '',
  equipmentId: item.equipmentId ?? '',
  equipmentName: item.equipmentName ?? '',
  activityId: item.activityId ?? '',
  activityName: item.activityName ?? '',
  performedById: item.performedById ?? '',
  performedByName: item.performedByName ?? '',
  performedAt: item.performedAt ?? '',
  trackingNumber: item.trackingNumber ?? '',
  result: item.result ?? 'ok',
  notes: item.notes ?? null,
  previousPerformedAt: item.previousPerformedAt ?? null,
  intervalMinutes: item.intervalMinutes ?? null,
});

const toAppQcExecutionCount = (
  item: QcExecutionControllerHistory200CountsItem,
): AppQcExecutionCount => ({
  equipmentId: item.equipmentId ?? '',
  equipmentName: item.equipmentName ?? '',
  activityId: item.activityId ?? '',
  activityName: item.activityName ?? '',
  count: item.count ?? 0,
});

const toOption = (item: { id?: string; name?: string }): AppQcFilterOption => ({
  id: item.id ?? '',
  name: item.name ?? '',
});

/** The filters as query parameters, each blank one left off the request. */
function toParams(filters: AppQcExecutionFilters): QcExecutionControllerHistoryParams {
  const trackingNumber = filters.trackingNumber?.trim() ?? '';
  const entries = Object.entries({ ...filters, trackingNumber }).filter(
    ([, value]) => value !== undefined && value !== '',
  );
  return Object.fromEntries(entries) as QcExecutionControllerHistoryParams;
}

// The generated types call every field required; a partial answer still maps to a whole one.
type Loose<T> = { readonly [K in keyof T]?: T[K] | null };

const toAppActivity = (item: Loose<QcDashboardActivity>): AppQcDashboardActivity => ({
  activityId: item.activityId ?? '',
  activityName: item.activityName ?? '',
  count: item.count ?? 0,
  lastPerformedAt: item.lastPerformedAt ?? null,
  averageIntervalMinutes: item.averageIntervalMinutes ?? null,
  maxIntervalMinutes: item.maxIntervalMinutes ?? null,
});

const toAppEquipment = (item: Loose<QcDashboardEquipment>): AppQcDashboardEquipment => ({
  equipmentId: item.equipmentId ?? '',
  equipmentName: item.equipmentName ?? '',
  retired: item.retired ?? false,
  visitCount: item.visitCount ?? 0,
  activityCount: item.activityCount ?? 0,
  lastVisitAt: item.lastVisitAt ?? null,
  lastInspectorName: item.lastInspectorName ?? null,
  minutesSinceLastVisit: item.minutesSinceLastVisit ?? null,
  averageIntervalMinutes: item.averageIntervalMinutes ?? null,
  maxIntervalMinutes: item.maxIntervalMinutes ?? null,
  activities: (item.activities ?? []).map(toAppActivity),
});

const toAppInspector = (item: Loose<QcDashboardInspector>): AppQcDashboardInspector => ({
  performedById: item.performedById ?? '',
  performedByName: item.performedByName ?? '',
  equipmentCount: item.equipmentCount ?? 0,
  visitCount: item.visitCount ?? 0,
  activityCount: item.activityCount ?? 0,
  firstVisitAt: item.firstVisitAt ?? '',
  lastVisitAt: item.lastVisitAt ?? '',
});

const toAppVisitExecution = (
  item: Loose<QcDashboardVisitExecution>,
): AppQcDashboardVisitExecution => ({
  executionId: item.executionId ?? '',
  activityId: item.activityId ?? '',
  activityName: item.activityName ?? '',
  notes: item.notes ?? null,
});

const toAppVisit = (item: Loose<QcDashboardVisit>): AppQcDashboardVisit => ({
  visitId: item.visitId ?? '',
  equipmentId: item.equipmentId ?? '',
  equipmentName: item.equipmentName ?? '',
  performedById: item.performedById ?? '',
  performedByName: item.performedByName ?? '',
  performedAt: item.performedAt ?? '',
  trackingNumber: item.trackingNumber ?? '',
  minutesSincePreviousVisit: item.minutesSincePreviousVisit ?? null,
  executions: (item.executions ?? []).map(toAppVisitExecution),
});

const toAppIssue = (item: Loose<QcDashboardIssue>): AppQcDashboardIssue => ({
  executionId: item.executionId ?? '',
  equipmentId: item.equipmentId ?? '',
  equipmentName: item.equipmentName ?? '',
  activityId: item.activityId ?? '',
  activityName: item.activityName ?? '',
  performedById: item.performedById ?? '',
  performedByName: item.performedByName ?? '',
  performedAt: item.performedAt ?? '',
  trackingNumber: item.trackingNumber ?? '',
  notes: item.notes ?? '',
});

const toAppDashboard = (answer: Loose<QcDashboard>): AppQcDashboard => ({
  from: answer.from ?? '',
  to: answer.to ?? '',
  summary: {
    equipmentWithVisitsCount: answer.summary?.equipmentWithVisitsCount ?? 0,
    visitCount: answer.summary?.visitCount ?? 0,
    activityCount: answer.summary?.activityCount ?? 0,
    inspectorCount: answer.summary?.inspectorCount ?? 0,
  },
  equipment: (answer.equipment ?? []).map(toAppEquipment),
  inspectors: (answer.inspectors ?? []).map(toAppInspector),
  visits: (answer.visits ?? []).map(toAppVisit),
  issues: (answer.issues ?? []).map(toAppIssue),
});

/** The dashboard's query parameters: the range as `period` or `from`/`to`, blank filters left off. */
function toDashboardParams(query: AppQcDashboardQuery): QcExecutionControllerDashboardParams {
  const { range, ...filters } = query;
  return { ...range, ...toParams(filters) };
}

/**
 * The QC records (issue #119) — Management and the System Admin read them, with the interval since
 * each one's previous record and the counts per activity per equipment, both computed by the API;
 * only the System Admin deletes one. Since issue #145 they also read the inspection monitoring
 * dashboard over the same records: visits, intervals per equipment and activity, and inspectors.
 */
@Injectable({ providedIn: 'root' })
export class QcExecutionsGateway {
  private readonly api = inject(QcExecutionsService);

  history(filters: AppQcExecutionFilters): Observable<AppQcExecutionHistory> {
    return this.api.qcExecutionControllerHistory(toParams(filters)).pipe(
      map((answer) => ({
        executions: (answer.executions ?? []).map(toAppQcExecution),
        counts: (answer.counts ?? []).map(toAppQcExecutionCount),
      })),
    );
  }

  dashboard(query: AppQcDashboardQuery): Observable<AppQcDashboard> {
    return this.api
      .qcExecutionControllerDashboard(toDashboardParams(query))
      .pipe(map(toAppDashboard));
  }

  filterOptions(): Observable<AppQcExecutionFilterOptions> {
    return this.api.qcExecutionControllerFilterOptions().pipe(
      map((answer) => ({
        equipment: (answer.equipment ?? []).map((item) => ({
          ...toOption(item),
          retired: item.retired ?? false,
        })),
        activities: (answer.activities ?? []).map(toOption),
        performers: (answer.performers ?? []).map(toOption),
      })),
    );
  }

  delete(id: string): Observable<void> {
    return this.api.qcExecutionControllerDelete(id);
  }
}
