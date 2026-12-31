import { Ensure, equals } from '@serenity-js/assertions';
import { GetRequest, LastResponse, PostRequest, Send } from '@serenity-js/rest';
import { tehranWallClockInstant } from '../common/jalali-datetime';
import type { ShiftRef } from '../common/time-filter';
import { ApiReader } from '../maintenance-management/maintenance-api';

/**
 * Production QC's HTTP contract (issue #119), as `docs/superpowers/plans/2026-11-16-production-qc.md`
 * pins it — the read models and the reads a domain `Interaction` performs as whichever actor it runs
 * as. Instants are ISO-8601; the Gherkin writes them as Tehran wall-clock «1405/07/01 08:00».
 */

/** One row of `GET qc-activities`, by name. */
export interface QcActivityReadModel {
  id: string;
  name: string;
  assignedEquipmentCount: number;
}

/** An activity assigned to an equipment, with its last execution there — over every record, ever. */
export interface QcActivityStatusReadModel {
  activityId: string;
  activityName: string;
  lastPerformedAt: string | null;
}

/** `GET qc-equipment/:equipmentId` and `GET qc-inspections/:equipmentId`. */
export interface QcEquipmentReadModel {
  id: string;
  name: string;
  retired: boolean;
  /** The activities currently assigned, by name. */
  activities: QcActivityStatusReadModel[];
}

/** What the inspector found of an activity they checked. */
export type QcResult = 'ok' | 'issue';

/** A result as the Gherkin writes it, and as its toggle in the recording dialog reads. */
export const QC_RESULT_LABELS: Record<QcResult, string> = {
  ok: 'مشکلی نبود',
  issue: 'ایراد داشت',
};

export const qcResultFrom = (label: string): QcResult => {
  const result = (Object.keys(QC_RESULT_LABELS) as QcResult[]).find(
    (candidate) => QC_RESULT_LABELS[candidate] === label,
  );
  if (!result) {
    throw new Error(`"${label}" is not a result of a QC activity.`);
  }
  return result;
};

/** One record of `POST qc-executions/search`, newest first. Names are the **current** ones. */
export interface QcExecutionReadModel {
  id: string;
  equipmentId: string;
  equipmentName: string;
  activityId: string;
  activityName: string;
  performedById: string;
  performedByName: string;
  performedAt: string;
  trackingNumber: string;
  result: QcResult;
  notes: string | null;
  /** The previous record of the same equipment and activity over **all** records — never the filtered set. */
  previousPerformedAt: string | null;
  /** Whole minutes since it, floored; null for the first record of the pair. */
  intervalMinutes: number | null;
}

/** Records per equipment and activity, over the filtered records. */
export interface QcExecutionCountReadModel {
  equipmentId: string;
  equipmentName: string;
  activityId: string;
  activityName: string;
  count: number;
}

export interface QcExecutionHistoryReadModel {
  executions: QcExecutionReadModel[];
  counts: QcExecutionCountReadModel[];
}

/**
 * One activity of a submission and what became of it — `POST qc-equipment/:id/executions` answers
 * 200 `{ results }`, one per submitted activity in the submitted order (issue #132).
 */
export interface QcSubmissionResultReadModel {
  activityId: string;
  /** Null when no activity has that id. */
  activityName: string | null;
  outcome: 'recorded' | 'refused';
  /** Set when recorded — the earlier record's id when a resend found it. */
  executionId: string | null;
  /** Set when refused: `qc-activity-not-assigned`, `qc-activity-not-found`. */
  problemType: string | null;
}

export interface QcSubmissionReadModel {
  results: QcSubmissionResultReadModel[];
}

/** A Tehran wall-clock minute as the Gherkin writes it — `"1405/07/01 08:00"`. */
export interface QcInstant {
  date: string;
  time: string;
}

/** «1405/07/01 08:00» → its date and time. */
export const qcInstantFrom = (text: string): QcInstant => {
  const [date, time] = text.trim().split(/\s+/);
  if (!date || !time) {
    throw new Error(`"${text}" is not a «YYYY/MM/DD HH:mm» instant.`);
  }
  return { date, time };
};

/**
 * The filters `POST qc-executions/search` takes and the Gherkin names: a range of Tehran wall-clock
 * minutes (both bounds inclusive) or shifts, and a tracking number. Absent means unfiltered.
 */
export interface QcExecutionFilters {
  from?: QcInstant;
  to?: QcInstant;
  shifts?: ShiftRef[];
  equipmentId?: string;
  trackingNumber?: string;
}

const isoInstantOf = ({ date, time }: QcInstant): string =>
  tehranWallClockInstant(date, time).toISOString();

/** The records' read; what is not filtered is left out of the body. */
export const searchQcExecutions = (filters: QcExecutionFilters = {}) => {
  const { from, to, shifts, equipmentId, trackingNumber } = filters;
  return PostRequest.to('qc-executions/search').with({
    ...(from === undefined ? {} : { from: isoInstantOf(from) }),
    ...(to === undefined ? {} : { to: isoInstantOf(to) }),
    ...(shifts === undefined ? {} : { shifts }),
    ...(equipmentId === undefined ? {} : { equipmentId }),
    ...(trackingNumber === undefined ? {} : { trackingNumber }),
  });
};

/**
 * The interval since the previous record as the business writes it: the non-zero parts of days,
 * hours and minutes joined by « و » — «1 روز و 3 ساعت و 20 دقیقه», «2 ساعت»; «0 دقیقه» for none
 * at all, «بدون سابقه قبلی» for the first record. The frontend renders `intervalMinutes` the same
 * way (the design's "UI" section); the suite reads the API, so it writes the label itself.
 */
export const intervalLabel = (intervalMinutes: number | null): string => {
  if (intervalMinutes === null) {
    return 'بدون سابقه قبلی';
  }
  const days = Math.floor(intervalMinutes / (24 * 60));
  const hours = Math.floor((intervalMinutes % (24 * 60)) / 60);
  const minutes = intervalMinutes % 60;
  const parts = [
    days > 0 ? `${days} روز` : undefined,
    hours > 0 ? `${hours} ساعت` : undefined,
    minutes > 0 ? `${minutes} دقیقه` : undefined,
  ].filter((part): part is string => part !== undefined);
  return parts.length === 0 ? '0 دقیقه' : parts.join(' و ');
};

/** The QR payload printed for an equipment (the design's "QR code" section). */
export const qrPayloadOf = (equipmentId: string): string =>
  `CABLAN-EQ:${equipmentId}`;

/** The equipment id a scanned payload names — what the in-app scanner hands the backend. */
export const equipmentIdInQrPayload = (payload: string): string => {
  const match = /^CABLAN-EQ:(.+)$/.exec(payload.trim());
  if (!match) {
    throw new Error(`"${payload}" is not a Cablan equipment QR payload.`);
  }
  return match[1];
};

const read = async <T>(actor: ApiReader, resource: string): Promise<T> => {
  await Send.a(GetRequest.to(resource)).performAs(actor);
  await Ensure.that(LastResponse.status(), equals(200)).performAs(actor);
  return actor.answer(LastResponse.body<T>());
};

export const readQcActivities = (
  actor: ApiReader,
): Promise<QcActivityReadModel[]> => read(actor, 'qc-activities');

export const readQcEquipment = (
  actor: ApiReader,
  equipmentId: string,
): Promise<QcEquipmentReadModel> => read(actor, `qc-equipment/${equipmentId}`);

export const readQcExecutionHistory = async (
  actor: ApiReader,
  filters: QcExecutionFilters = {},
): Promise<QcExecutionHistoryReadModel> => {
  await Send.a(searchQcExecutions(filters)).performAs(actor);
  await Ensure.that(LastResponse.status(), equals(200)).performAs(actor);
  return actor.answer(LastResponse.body<QcExecutionHistoryReadModel>());
};
