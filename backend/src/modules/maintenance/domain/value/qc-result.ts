/** What a QC check found: nothing wrong («مشکلی نبود»), or an issue («ایراد داشت»). */
export type QcResult = 'ok' | 'issue';

export const QC_RESULTS: readonly QcResult[] = ['ok', 'issue'];
