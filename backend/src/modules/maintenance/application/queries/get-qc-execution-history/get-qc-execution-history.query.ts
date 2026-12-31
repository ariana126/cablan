import { ShiftRef } from '@framework/application';
import { QcExecutionCriteria } from '@maintenance/application/service/qc-execution-filter';

/**
 * The QC records' filters as asked for: the reader's own, with the shifts in
 * place of their windows. `shifts` excludes `from` and `to`; `[]` matches
 * nothing.
 */
export interface QcExecutionHistoryCriteria extends Omit<
  QcExecutionCriteria,
  'windows'
> {
  readonly shifts: ShiftRef[] | null;
}

/**
 * The QC records the filters admit, with their intervals and their counts
 * per activity per equipment — the plant-wide records (every filter
 * optional) and the folder's records (by its equipment) alike.
 */
export class GetQcExecutionHistoryQuery {
  constructor(public readonly criteria: QcExecutionHistoryCriteria) {}
}
