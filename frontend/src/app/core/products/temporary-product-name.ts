import { toLatinDigits } from '../i18n/persian-numerals';

const STAR = '*';

/** A temporary product's name without the star that marks it: one star at the end, and the space
 * before it. Any star before that one is part of the name. */
export function withoutStar(name: string): string {
  const trimmed = name.trim();
  return trimmed.endsWith(STAR) ? trimmed.slice(0, -STAR.length).trim() : trimmed;
}

/** The full name the API stores for a temporary product typed as `typed` (issue #152) — the same
 * rule, to say it beforehand; `''` when nothing but the star was typed. */
export function temporaryProductName(typed: string): string {
  const name = withoutStar(toLatinDigits(typed));
  return name === '' ? '' : `${name} ${STAR}`;
}
