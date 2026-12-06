import { formatQcDuration } from '../../core/qc/qc-interval';
import { qcTime } from '../../core/qc/qc-time';

/**
 * A listed equipment with no visit in the range (issue #145). Neutral by rule: no record, or a long
 * gap, is not by itself under-performance — so no warning colour and no word of fault.
 */
export const NO_VISIT_IN_RANGE = 'بدون ثبت در این بازه';

/** A last visit's (or record's) time, or `NO_VISIT_IN_RANGE`. */
export const lastVisitLabel = (at: string | null): string =>
  at === null ? NO_VISIT_IN_RANGE : qcTime(at);

/**
 * The time from the last visit to the range's end: «… پیش» for a preset (whose end is now), «…
 * پیش از پایان بازه» for a custom range, whose end may be long past.
 */
export const sinceLastVisitLabel = (minutes: number, rangeIsPreset: boolean): string =>
  `${formatQcDuration(minutes)} ${rangeIsPreset ? 'پیش' : 'پیش از پایان بازه'}`;
