import { toLatinDigits } from '../i18n/persian-numerals';

/**
 * The code of a folder or product in the product tree (issue #148): its own segment of the full
 * code. The server assigns it — two digits, 01 to 99, shared by the folders and products of one
 * parent. An unclassified product (issue #149) is coded `TMP-<n>`, which no one may type but which
 * stays until its code is edited.
 */
const TWO_DIGITS = /^(?:0[1-9]|[1-9][0-9])$/;
const TEMPORARY = /^TMP-(\d+)$/;

/** Whether `code` is one a person may give a node: two digits, 01 to 99. */
export function isTreeNodeCode(code: string): boolean {
  return TWO_DIGITS.test(code);
}

/**
 * The code typed for a node whose code is `current`, trimmed and in Latin digits — or `undefined`
 * when it is the code the node already has, which is then neither checked nor sent.
 */
export function changedTreeNodeCode(typed: string, current: string | null): string | undefined {
  const code = toLatinDigits(typed.trim());
  return code === (current ?? '') ? undefined : code;
}

/** Orders siblings by code: two-digit codes, then any other, then none, and `TMP-<n>` last
 * by number. */
export function compareTreeNodeCodes(a: string | null, b: string | null): number {
  const byRank = rankOf(a) - rankOf(b);
  if (byRank !== 0 || a === null || b === null) {
    return byRank;
  }
  const temporary = [TEMPORARY.exec(a), TEMPORARY.exec(b)];
  return temporary[0] !== null && temporary[1] !== null
    ? Number(temporary[0][1]) - Number(temporary[1][1])
    : a.localeCompare(b, 'en');
}

function rankOf(code: string | null): number {
  if (code === null) {
    return 2;
  }
  if (isTreeNodeCode(code)) {
    return 0;
  }
  return TEMPORARY.test(code) ? 3 : 1;
}
