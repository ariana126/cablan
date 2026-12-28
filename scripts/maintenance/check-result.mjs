// How every check of a maintenance round builds its result: { status: 'ok', items, figures } or
// { status: 'not-checked', reason }. Results are committed to a public repository, so a reason never
// quotes an error's own text, which may hold a path or part of the input.
import { itemId } from './facts.mjs';

/** Why an input can't be used, in words that are safe to publish. */
export class Unusable extends Error {}

export function notChecked(error, otherwise) {
  return { status: 'not-checked', reason: error instanceof Unusable ? error.message : otherwise };
}

/**
 * The text of an output file. `output` is that text, or { reason } when the script that writes the
 * file said why it couldn't; undefined when there is no file.
 */
export function textOf(output, what) {
  if (typeof output === 'string') return output;
  throw new Unusable(output?.reason ?? `${what}: no output was found`);
}

/** Collects a check's items. The same rule matching the same thing twice in one file is numbered. */
export function itemsOf(check) {
  const seen = new Map();
  const items = [];
  const add = (place, rule, title) => {
    const key = JSON.stringify([place, rule]);
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    items.push({ id: itemId(check, place, count === 1 ? rule : `${rule}#${count}`), check, title, place });
  };
  return { items, add };
}

export function parseJson(text) {
  if (!text?.trim()) throw new Unusable('the tool printed nothing');
  try {
    return JSON.parse(text);
  } catch {
    // The parser's own message quotes the text.
    throw new Unusable("the tool's output is not whole JSON");
  }
}
