/** What a QC record says of its activity: found fine, or a problem found. */
export type QcResult = 'ok' | 'issue';

export const QC_RESULT_LABELS: Readonly<Record<QcResult, string>> = {
  ok: 'مشکلی نبود',
  issue: 'ایراد داشت',
};
