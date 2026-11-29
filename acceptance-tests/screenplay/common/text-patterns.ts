/** `text` as a regular expression matching exactly that text — for an accessible name the suite
 * knows only part of (a product option followed by its code, say). */
export const escapedForARegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
