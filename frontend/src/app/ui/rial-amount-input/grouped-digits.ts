import { toLatinDigits, toPersianDigits } from '../../core/i18n/persian-numerals';

/** A field's text and where its caret stands in it. */
export interface GroupedDigits {
  readonly text: string;
  readonly caret: number;
}

/** The separator `formatPersianNumber` writes (U+066C). */
export const THOUSANDS_SEPARATOR = '٬';

const SEPARATORS = /[,٬\s]/g;
const ANY_DIGIT = /[0-9۰-۹٠-٩]/;

/**
 * A whole number as it is being typed, its digits Persian and grouped in threes, with the caret kept
 * after the same digits as before. Whole numbers read exactly as `formatPersianNumber` writes them,
 * so a field and the page around it agree; the digits never pass through `Number`, so leading zeros
 * and very long input are neither dropped nor rounded.
 *
 * Text that isn't a whole number comes back untouched: correcting it silently would hide the mistake
 * from the field's own validation message.
 */
export function groupDigits(text: string, caret: number): GroupedDigits {
  const digits = toLatinDigits(text.replace(SEPARATORS, ''));
  if (!/^\d*$/.test(digits)) {
    return { text, caret };
  }
  const grouped = toPersianDigits(digits.replace(/\B(?=(\d{3})+$)/g, THOUSANDS_SEPARATOR));
  const digitsBeforeCaret = [...text.slice(0, caret)].filter((c) => ANY_DIGIT.test(c)).length;
  return { text: grouped, caret: positionAfterDigits(grouped, digitsBeforeCaret) };
}

/** The index just after the `count`-th digit of `text`; 0 for none. */
function positionAfterDigits(text: string, count: number): number {
  let position = 0;
  for (let seen = 0; seen < count; position++) {
    if (ANY_DIGIT.test(text[position])) {
      seen++;
    }
  }
  return position;
}
