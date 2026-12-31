import {
  AnswersQuestions,
  CollectsArtifacts,
  UsesAbilities,
} from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import {
  GetRequest,
  HTTPRequest,
  LastResponse,
  PostRequest,
  Send,
} from '@serenity-js/rest';
import {
  jalaliDateToIsoDate,
  tehranWallClockInstant,
} from '../common/jalali-datetime';
import { MaintenanceHistoryView } from '../common/maintenance-history-view-context';

/**
 * The maintenance API's read side, as `docs/superpowers/plans/2026-10-29-maintenance-management.md`
 * pins it, and reads that a domain `Interaction` performs as whichever actor it runs as. Dates are
 * ISO `YYYY-MM-DD`; instants ISO-8601.
 */

export interface EquipmentReadModel {
  id: string;
  name: string;
  retired: boolean;
}

/**
 * An activity's specialty on the wire (issue #108): electrical («برق») or mechanical («مکانیک»);
 * `null` for an activity registered before specialties existed, until the system admin assigns one.
 */
export type ActivitySpecialty = 'electrical' | 'mechanical';

/** The specialties as the business names them — the Gherkin's words, and the pages'. */
export const specialtyLabels: Record<ActivitySpecialty, string> = {
  electrical: 'برق',
  mechanical: 'مکانیک',
};

/** «برق» → `electrical`; anything else is a step written wrong, not a specialty. */
export const specialtyNamed = (label: string): ActivitySpecialty => {
  const specialty = (Object.keys(specialtyLabels) as ActivitySpecialty[]).find(
    (key) => specialtyLabels[key] === label.trim(),
  );
  if (!specialty) {
    throw new Error(
      `"${label}" is not a specialty — expected «برق» or «مکانیک».`,
    );
  }
  return specialty;
};

/**
 * The specialty an activity is registered with when the Gherkin names none — every scenario
 * written before issue #108 registers activities without one, and any specialty serves them.
 */
export const UNSTATED_SPECIALTY: ActivitySpecialty = 'mechanical';

export interface PmPlanItemReadModel {
  id: string;
  activityId: string;
  activityName: string;
  activitySpecialty?: ActivitySpecialty | null;
  intervalDays: number;
  firstDueDate: string;
  nextDueDate: string;
}

/**
 * A deactivated plan row (issue #91): read-only, with the last interval and the first due date of
 * its schedule, and the instant it was deactivated (ISO-8601). Re-adding the activity afterwards
 * makes a new, active row with its own id — this one stays as it was.
 */
export interface InactivePmPlanItemReadModel {
  id: string;
  activityId: string;
  activityName: string;
  activitySpecialty?: ActivitySpecialty | null;
  intervalDays: number;
  firstDueDate: string;
  deactivatedAt: string;
}

export interface EquipmentDetailsReadModel extends EquipmentReadModel {
  /** Active rows only. */
  planItems: PmPlanItemReadModel[];
  /** Deactivated rows, `deactivatedAt` ascending. */
  inactivePlanItems: InactivePmPlanItemReadModel[];
}

export interface MaintenanceActivityReadModel {
  id: string;
  name: string;
  specialty: ActivitySpecialty | null;
}

export interface DailyPmTaskReadModel {
  equipmentId: string;
  equipmentName: string;
  planItemId: string;
  activityId: string;
  activityName: string;
  dueDate: string;
  status: 'due' | 'overdue';
  daysOverdue: number;
}

export type OccurrenceStatus =
  'on_time' | 'late' | 'missed' | 'overdue' | 'due' | 'upcoming';

/**
 * One row of `GET pm-schedule/overview` (and `…/calendar`) — issue #90's `PmOccurrence`
 * (`docs/superpowers/plans/2026-11-01-pm-schedule-calendar.md`, "HTTP contract (pinned)").
 */
export interface PmOccurrenceReadModel {
  equipmentId: string;
  equipmentName: string;
  equipmentRetired: boolean;
  planItemId: string;
  activityId: string;
  activityName: string;
  activitySpecialty?: ActivitySpecialty | null;
  dueDate: string;
  /** The Tehran date performed when `late`, the due date otherwise — where the calendar puts it. */
  calendarDate: string;
  status: OccurrenceStatus;
  performedAt: string | null;
  performedById: string | null;
  performedBy: string | null;
  /** Whole Tehran days from the due date to the recording — a positive integer when `late`, else null. */
  daysLate: number | null;
  notes: string | null;
}

/**
 * The due-date range `GET pm-schedule/overview` requires (issue #90), in Jalali `YYYY/MM/DD` as the
 * Gherkin writes it. Either bound may be left out — only to try the 400
 * `invalid-pm-schedule-range` that follows.
 */
export interface PmScheduleRange {
  from?: string;
  to?: string;
}

/** `pm-schedule/overview?from=…&to=…`, the bounds as ISO dates; a missing bound is not sent. */
export const pmOverviewResource = ({ from, to }: PmScheduleRange): string => {
  const query = new URLSearchParams();
  if (from !== undefined) {
    query.set('from', jalaliDateToIsoDate(from));
  }
  if (to !== undefined) {
    query.set('to', jalaliDateToIsoDate(to));
  }
  const search = query.toString();
  return search === ''
    ? 'pm-schedule/overview'
    : `pm-schedule/overview?${search}`;
};

/**
 * One entry of `POST equipment/:id/maintenance-history/search` — since issue #114 either a
 * recording (`kind: 'executed'`) or an occurrence that went undone until the next one came due
 * (`kind: 'missed'`, computed, never stored), as `docs/superpowers/plans/2026-11-10-orders-and-pm-
 * history-ux.md` pins it. Newest first by the entry's history date (a recording's Tehran day, a
 * missed occurrence's due date).
 */
export type MaintenanceHistoryEntryReadModel =
  MaintenanceExecutionReadModel | MissedOccurrenceReadModel;

interface MaintenanceHistoryEntryBase {
  /** The plan row it belongs to (issue #110), active or deactivated. */
  planItemId: string;
  /** A recording's snapshot of the activity's name; a missed occurrence's plan row's name. */
  activityName: string;
  /** The activity's current specialty (issue #108) — null while a legacy activity has none. */
  activitySpecialty: ActivitySpecialty | null;
  dueDate: string;
}

/** A recording — what every history fact phrased about «انجام» / «سابقه انجام» speaks of. */
export interface MaintenanceExecutionReadModel extends MaintenanceHistoryEntryBase {
  kind: 'executed';
  /** The execution's own id (issue #110 — what deleting one addresses). */
  id: string;
  /**
   * The equipment's operating hours since the activity was last done, as recorded (issue #108),
   * or null when the recording gave none. A number on the wire; read through `Number()` all the
   * same, so a decimal serialised as text («1250.50») reads as the same amount.
   */
  operatingHours: number | string | null;
  performedAt: string;
  performedBy: string;
  status: 'on_time' | 'late';
  notes: string | null;
  /** As on an overview occurrence: a positive integer when `late`, else null. */
  daysLate: number | null;
}

/** An occurrence nobody recorded before the next one came due (issue #114): nothing was done. */
export interface MissedOccurrenceReadModel extends MaintenanceHistoryEntryBase {
  kind: 'missed';
  id: null;
  operatingHours: null;
  performedAt: null;
  performedBy: null;
  status: 'missed';
  notes: null;
  daysLate: null;
}

export const isAnExecution = (
  entry: MaintenanceHistoryEntryReadModel,
): entry is MaintenanceExecutionReadModel => entry.kind === 'executed';

/** `POST equipment/:id/maintenance-history/search` — the one read of a history. */
export const maintenanceHistoryResource = (equipmentId: string): string =>
  `equipment/${equipmentId}/maintenance-history/search`;

/** What takes «23:59» to «23:59:59.999», so that a range holds the whole of its last minute. */
const REST_OF_THE_LAST_MINUTE_MS = 59_999;

/**
 * The body of that read. A range of days goes as instants, from the Tehran start of its first day to
 * the end of its last: a recording is selected by when it was done, a missed occurrence by its due
 * date. No selection is `{}`, the whole history.
 */
export const maintenanceHistorySearch = (view: MaintenanceHistoryView) => {
  if (view === undefined) {
    return {};
  }
  if ('shifts' in view) {
    return { shifts: view.shifts };
  }
  return {
    from: tehranWallClockInstant(view.from, '00:00').toISOString(),
    to: new Date(
      tehranWallClockInstant(view.to, '23:59').getTime() +
        REST_OF_THE_LAST_MINUTE_MS,
    ).toISOString(),
  };
};

/** A delay amount as the business writes it — «6 روز», or «-» when there is none. */
export const delayAmountLabel = (daysLate: number | null): string =>
  daysLate === null ? '-' : `${daysLate} روز`;

/**
 * Operating hours as the history shows them — «1250.5 ساعت», or «ثبت نشده» when the recording gave
 * none (never «0 ساعت»: zero is a reading, an absent value is not).
 */
export const operatingHoursLabel = (
  operatingHours: number | string | null,
): string =>
  operatingHours === null ? 'ثبت نشده' : `${Number(operatingHours)} ساعت`;

/** The statuses as the business names them — the Gherkin's words, and the pages'. */
export const occurrenceStatusLabels: Record<OccurrenceStatus, string> = {
  on_time: 'بموقع',
  late: 'با تاخیر',
  missed: 'انجام نشده',
  overdue: 'عقب افتاده',
  due: 'سررسیده',
  upcoming: 'آینده',
};

export type ApiReader = UsesAbilities & AnswersQuestions & CollectsArtifacts;

/** Sends `request` as `actor`, and answers the body of its 200. */
export const read = async <T>(
  actor: ApiReader,
  request: HTTPRequest,
): Promise<T> => {
  await Send.a(request).performAs(actor);
  await Ensure.that(LastResponse.status(), equals(200)).performAs(actor);
  return actor.answer(LastResponse.body<T>());
};

export const readEquipmentList = (
  actor: ApiReader,
): Promise<EquipmentReadModel[]> => read(actor, GetRequest.to('equipment'));

export const readEquipment = (
  actor: ApiReader,
  equipmentId: string,
): Promise<EquipmentDetailsReadModel> =>
  read(actor, GetRequest.to(`equipment/${equipmentId}`));

export const readMaintenanceActivities = (
  actor: ApiReader,
): Promise<MaintenanceActivityReadModel[]> =>
  read(actor, GetRequest.to('maintenance-activities'));

export const readDailyPmSchedule = (
  actor: ApiReader,
): Promise<DailyPmTaskReadModel[]> =>
  read(actor, GetRequest.to('pm-schedule/daily'));

export const readPmOverview = (
  actor: ApiReader,
  range: Required<PmScheduleRange>,
): Promise<PmOccurrenceReadModel[]> =>
  read(actor, GetRequest.to(pmOverviewResource(range)));

/** Every entry — recordings and missed occurrences — of the whole history, or of a selection. */
export const readMaintenanceHistory = (
  actor: ApiReader,
  equipmentId: string,
  view?: MaintenanceHistoryView,
): Promise<MaintenanceHistoryEntryReadModel[]> =>
  read(
    actor,
    PostRequest.to(maintenanceHistoryResource(equipmentId)).with(
      maintenanceHistorySearch(view),
    ),
  );

/** The recordings alone, newest first — the history as it was before issue #114. */
export const readMaintenanceExecutions = async (
  actor: ApiReader,
  equipmentId: string,
): Promise<MaintenanceExecutionReadModel[]> =>
  (await readMaintenanceHistory(actor, equipmentId)).filter(isAnExecution);

/**
 * The one equipment the system has by `name`, read from `GET equipment` — for a fact about
 * equipment whose name the scenario changed or reused (issue #110): the suite's registry knows it
 * by the name it was registered with, and a deleted one's id is gone.
 */
export const readTheEquipmentNamed = async (
  actor: ApiReader,
  name: string,
): Promise<EquipmentReadModel> => {
  const named = (await readEquipmentList(actor)).filter(
    (equipment) => equipment.name === name,
  );
  if (named.length !== 1) {
    throw new Error(
      `Expected exactly one equipment named "${name}", found ${named.length}.`,
    );
  }
  return named[0];
};
