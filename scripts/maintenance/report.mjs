// What a maintenance report says in a form that scripts use: its items under "Needs you" and the IDs that it names
// (design: docs/superpowers/specs/2026-12-29-maintenance-findings-commands-design.md). Pure.
import { itemsIn } from './facts.mjs';

export const NEEDS_YOU = '## Needs you';
// The checks of the agents' findings. The scripts' ones are in the facts.
const AGENT_CHECKS = ['sessions', 'security', 'performance', 'code-quality', 'docs', 'disk', 'explored'];

export const linesOf = (text) => text.split(/\r?\n/).map((line) => line.trimEnd());

/**
 * The numbered items under "Needs you", each as Markdown without its number and indent, and the number of the first
 * line there that belongs to none, or 0. Null when the report has no such part. As in Markdown, an item holds what
 * is indented as far as its text, and plain lines right after it.
 */
export function needsYou(report) {
  const lines = linesOf(report);
  const start = lines.indexOf(NEEDS_YOU) + 1;
  if (!start) return null;
  const end = lines.findIndex((line, index) => index >= start && /^##? /.test(line));
  const section = lines.slice(start, end < 0 ? undefined : end).map((line) => line.replaceAll('\t', '    '));
  if (/^Nothing\.?$/.test(section.join('\n').trim())) return { items: [], strayLine: 0 };

  const items = [];
  let strayLine = 0;
  let textAt = Infinity;
  section.forEach((line, index) => {
    const indent = line.search(/\S/);
    if (!line || indent >= textAt) {
      if (textAt < Infinity) items.at(-1).push(line.slice(textAt));
      return;
    }
    const marker = /^ {0,3}\d+[.)] +/.exec(line)?.[0];
    const wrapped = textAt < Infinity && section[index - 1] && !/^ *([-*+>|#]|```)/.test(line);
    if (marker) {
      items.push([line.slice(marker.length)]);
      textAt = marker.length;
    } else if (wrapped) items.at(-1).push(line.slice(indent));
    else {
      textAt = Infinity;
      strayLine ||= start + index + 1;
    }
  });
  return { items: items.map((item) => item.join('\n').trim()), strayLine };
}

/** The one of `known`, a Set, that `word` is, also with the full stop of a sentence after it. */
const knownIn = (word, known) => [word, word.replace(/\.+$/, '')].find((each) => known.has(each));

/** The ones of `knownIds` that `text` names, in its order. The start of a longer ID isn't one. */
export function idsNamedIn(text, knownIds) {
  const known = new Set(knownIds);
  const words = text.match(/[A-Za-z0-9._-]+/g) ?? [];
  return [...new Set(words.map((word) => knownIn(word, known)).filter(Boolean))];
}

/** The IDs of everything that the rows of findings.md and the facts hold. */
export const knownIdsOf = (facts, findings) => [...findings, ...itemsIn(facts)].map(({ id }) => id);

/**
 * The IDs in backticks in `items` that nothing has, also where one pair holds several. What starts with a check's name
 * looks like an ID, but not a file's name: a script's ID ends in a hash, and an agent's has no extension.
 */
export function unknownIds(items, facts, findings) {
  const known = new Set(knownIdsOf(facts, findings));
  const checks = [...Object.keys(facts.checks), ...AGENT_CHECKS];
  const looksLikeId = (word) =>
    !checks.includes(word) && !/\.[a-z]+$/.test(word) && checks.some((check) => word.startsWith(`${check}-`));
  // Each item on its own, so that a lost backtick in one hides nothing in the next.
  const inBackticks = items.flatMap((item) => [...item.matchAll(/`([^`]+)`/g)]);
  const words = inBackticks.flatMap((match) => {
    const parts = match[1].split(/[\s,;]+/).filter(Boolean);
    // Anything else in it makes it a command or a sentence.
    return parts.every((part) => knownIn(part, known) || looksLikeId(part)) ? parts : [];
  });
  return [...new Set(words.filter((word) => !knownIn(word, known)))];
}

/** Markdown's text without its marks, on one line. What is in backticks stays as it is. */
function plain(markdown) {
  return markdown
    .split(/(`[^`]*`)/)
    .map((part, index) => {
      if (index % 2) return part.slice(1, -1);
      return part
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/(\*{1,3})(?=\S)([^]*?\S)\1/g, '$2')
        .replace(/(?<!\w)(_{1,3})(?=\S)([^]*?\S)\1(?!\w)/g, '$2')
        .replace(/\\([^\w\s])/g, '$1');
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * An item of "Needs you" as its title, in plain text, and the rest, in Markdown. The title is the bold start, or else
 * the first sentence. A bracket after it that holds only IDs is in neither.
 */
export function titleAndText(item, knownIds) {
  const known = new Set(knownIds);
  const bold = /^(\*\*|__)(?=\S)([^]*?\S)\1/.exec(item);
  // A sentence ends at the latest where a blank line, a list, a quote or a code block follows.
  const [paragraph] = item.split(/\n(?=\s*(?:\n|[-*+>] |\d+[.)] |```))/);
  const start = bold?.[0] ?? /^[^]*?[.!?…]["')*_]*(?=\s|$)/.exec(paragraph)?.[0] ?? paragraph;

  let text = item.slice(start.length);
  const bracket = /^\s*\(([^()]*)\)/.exec(text);
  const words = bracket?.[1].split(/[\s,;`]+/).filter(Boolean) ?? [];
  if (words.length && words.every((word) => known.has(word))) text = text.slice(bracket[0].length);
  // The punctuation between the title and the rest belongs to neither.
  return { title: plain(bold?.[2] ?? start), text: text.replace(/^\s*[.,:;](?=\s|$)/, '').trim() };
}
