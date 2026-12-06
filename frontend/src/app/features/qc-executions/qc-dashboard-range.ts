import { required, schema, validate } from '@angular/forms/signals';

import { tehranInstant } from '../../core/date/tehran-wall-clock';
import { qcTime } from '../../core/qc/qc-time';

/** «بازه دلخواه»'s two bounds, as the Jalali pickers write them (Tehran wall-clock fields). */
export interface CustomRangeModel {
  readonly from: Date | null;
  readonly to: Date | null;
}

/**
 * Both bounds picked, the end not before the start (issue #145). The ordering error sits under the
 * end, the field most likely just set — as `dateRangeSchema` does. One minute for both is a range:
 * both ends are inclusive and the end minute is taken whole (`customRangeOf`).
 */
export const customRangeSchema = schema<CustomRangeModel>((path) => {
  required(path.from, { message: 'آغاز بازه را انتخاب کنید.' });
  required(path.to, { message: 'پایان بازه را انتخاب کنید.' });
  validate(path.to, ({ value, valueOf }) => {
    const to = value();
    const from = valueOf(path.from);
    return from !== null && to !== null && to.getTime() < from.getTime()
      ? { kind: 'unorderedRange', message: 'زمان پایان نباید پیش از زمان شروع باشد.' }
      : undefined;
  });
});

/** A valid custom range as the dashboard takes it: inclusive instants, the end minute whole. */
export function customRangeOf(model: CustomRangeModel): { from: string; to: string } {
  if (model.from === null || model.to === null) {
    throw new Error('customRangeOf needs both bounds; validate with customRangeSchema first.');
  }
  return { from: tehranInstant(model.from, 'start'), to: tehranInstant(model.to, 'end') };
}

/** The line under the filters: the range the answer covers, Jalali, on Tehran's clock. */
export function appliedRangeLabel(from: string, to: string): string {
  return `بازه اعمال‌شده: ${qcTime(from)} تا ${qcTime(to)} (به وقت تهران)`;
}
