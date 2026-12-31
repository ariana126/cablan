import { qcTime } from '../../core/qc/qc-time';

/** The line under the filters for an answer no filter names: its bounds, Jalali, on Tehran's clock. */
export function appliedRangeLabel(from: string, to: string): string {
  return `بازه اعمال‌شده: ${qcTime(from)} تا ${qcTime(to)} (به وقت تهران)`;
}
