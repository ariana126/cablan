import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import { QcExecutionsService } from '../../api/qc-executions/qc-executions.service';
import {
  QcDashboard,
  QcDashboardActivity,
  QcDashboardEquipment,
  QcDashboardInspector,
  QcDashboardIssue,
  QcDashboardRequestDto,
  QcDashboardVisit,
  QcDashboardVisitExecution,
  QcExecutionControllerHistory200CountsItem,
  QcExecutionControllerHistory200ExecutionsItem,
  QcExecutionSearchDto,
} from '../../api/model';
import { AppShiftPreset, AppShiftRef } from '../shift-scheduling/shift-scheduling-gateway';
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
  /** Not together with `from`/`to`; `[]` matches nothing. */
  readonly shifts?: readonly AppShiftRef[];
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

/** What the dashboard covers. A range has both its bounds, as inclusive ISO instants. */
export type AppQcDashboardRange =
  | { readonly preset: AppShiftPreset }
  | { readonly shifts: readonly AppShiftRef[] }
  | { readonly from: string; readonly to: string };

/** The dashboard's filters; `''` (or a tracking number of spaces) is no filter. */
export interface AppQcDashboardQuery {
  /**
   * `undefined` leaves it to the server: «روز قبلی», or the last 24 hours where no shift program
   * covers now. Only this has that fallback; `previous-day` asked for by name is then empty.
   */
  readonly range: AppQcDashboardRange | undefined;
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

/** One activity on one listed equipment; every duration whole minutes, `null` when no stretch
 * of consecutive shifts holds two of its records. */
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
  /** From the last visit to the dashboard's `to`. */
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
  /** Since the equipment's previous visit in the same run of consecutive shifts, or in the range;
   * `null` for the first. */
  readonly minutesSincePreviousVisit: number | null;
  /** The same from the inspector's own previous visit, whatever the equipment. */
  readonly minutesSinceInspectorsPreviousVisit: number | null;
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
  /** From the start of what it covers to the end its figures are measured to, ISO; equal when it
   * covers nothing. */
  readonly from: string;
  readonly to: string;
  /** The preset it answers, asked for or the server's own choice. */
  readonly preset: AppShiftPreset | null;
  /** The shifts it covers; `null` for a free range and for the last 24 hours. */
  readonly shifts: readonly AppShiftRef[] | null;
  /** The shifts aren't consecutive, and the time between them is in no gap. */
  readonly separateShifts: boolean;
  /** `to` is the server's now: a shift is still running, or these are the last 24 hours. */
  readonly endsNow: boolean;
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

/** The filters as a request's body, each blank one left off. */
function toSearchDto(filters: AppQcExecutionFilters): QcExecutionSearchDto {
  const trackingNumber = filters.trackingNumber?.trim() ?? '';
  const entries = Object.entries({ ...filters, trackingNumber }).filter(
    ([, value]) => value !== undefined && value !== '',
  );
  return Object.fromEntries(entries) as QcExecutionSearchDto;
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
  minutesSinceInspectorsPreviousVisit: item.minutesSinceInspectorsPreviousVisit ?? null,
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
  preset: answer.preset ?? null,
  shifts: answer.shifts ?? null,
  separateShifts: answer.separateShifts ?? false,
  endsNow: answer.endsNow ?? false,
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

function toDashboardDto({ range, ...filters }: AppQcDashboardQuery): QcDashboardRequestDto {
  return { ...range, ...toSearchDto(filters) } as QcDashboardRequestDto;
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
    return this.api.qcExecutionControllerHistory(toSearchDto(filters)).pipe(
      map((answer) => ({
        executions: (answer.executions ?? []).map(toAppQcExecution),
        counts: (answer.counts ?? []).map(toAppQcExecutionCount),
      })),
    );
  }

  dashboard(query: AppQcDashboardQuery): Observable<AppQcDashboard> {
    return this.api.qcExecutionControllerDashboard(toDashboardDto(query)).pipe(map(toAppDashboard));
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
