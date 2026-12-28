// What the run records (docs/superpowers/runs/) suggest changing, and the manual checks they leave open.
import { parseRecord } from '../run-records/record.mjs';
import { itemsOf } from './check-result.mjs';

const HEADING = /^What to change:?[ \t]*(.*)$/im;
// The line that starts another part: a Markdown heading, a line in bold, or one that ends with a colon.
const NEXT_PART = /^(#+ .*|\*\*.*\*\*:?|(?!\d+\. |[-*] )\S.*:)[ \t]*$/m;
// "None" as the whole answer, not the start of a sentence such as "None of the reviews…".
const NONE = /^(none|nothing)( to change)?\s*([.,;:]|$)/i;
// An open check has no fixed form in a record, so this only looks for how one is usually put.
const OPEN_CHECK =
  /\b(is|are|still|remains?) open\b|\b(never|not|not yet) (been )?(done|checked|compared|tested|tried|verified)\b|\buntested\b/i;

const joined = (lines) => lines.join(' ').replace(/\s+/g, ' ').trim();

/**
 * The text's paragraphs and list items, each with its wrapped lines joined. What is indented under a numbered
 * item is part of it.
 */
function blocks(text) {
  const found = [];
  let block = null;
  let numbered = null;
  for (const line of text.split('\n')) {
    if (!line.trim()) {
      block = null;
      continue;
    }
    const [, indent, number, itemText] = /^(\s*)(?:(\d+)\.|[-*])\s+(.*)$/.exec(line) ?? [];
    if (numbered && line.search(/\S/) > numbered.indent) numbered.lines.push(line);
    else if (block && itemText === undefined) block.lines.push(line);
    else {
      block = { numbered: Boolean(number), indent: indent?.length, lines: [itemText ?? line] };
      numbered = number ? block : null;
      found.push(block);
    }
  }
  return found.map((each) => ({ numbered: each.numbered, text: joined(each.lines) }));
}

/** `lessons` cut into what is suggested and the rest; throws when the suggestions can't be found. */
function suggestions(lessons) {
  if (NONE.test(lessons) && !/^\s*\d+\.\s/m.test(lessons)) return { changes: [], rest: blocks(lessons) };
  const heading = HEADING.exec(lessons);
  if (!heading) throw new Error('it has no "What to change" part');
  const after = lessons.slice(heading.index + heading[0].length);
  const end = NEXT_PART.exec(after)?.index ?? after.length;
  const below = blocks(after.slice(0, end));
  const changes = below.filter((block) => block.numbered).map((block) => block.text);
  if (changes.length === 0 && !NONE.test(heading[1] || below[0]?.text || '')) {
    throw new Error('its "What to change" part has no numbered items');
  }
  const rest = [lessons.slice(0, heading.index), after.slice(end)].flatMap(blocks);
  return { changes, rest: [...rest, ...below.filter((block) => !block.numbered)] };
}

/** `records` are the run records as { name, text }. One that can't be read is named in `unreadable`. */
export function readLessons(records) {
  const { items, add } = itemsOf('lessons');
  const unreadable = [];
  let lessons = 0;
  let openChecks = 0;
  for (const { name, text } of records) {
    let sections;
    try {
      sections = parseRecord(text);
    } catch {
      unreadable.push({ record: name, reason: 'it is not in the format of a run record' });
      continue;
    }
    let rest;
    try {
      const { changes, ...others } = suggestions(sections.lessons);
      ({ rest } = others);
      for (const change of changes) add(name, `change:${change}`, change);
      lessons += changes.length;
    } catch (error) {
      unreadable.push({ record: name, reason: error.message });
      rest = blocks(sections.lessons);
    }
    for (const { text: line } of [...rest, ...blocks(sections.notes)].filter((block) => OPEN_CHECK.test(block.text))) {
      add(name, `open-check:${line}`, `maybe an open check: ${line}`);
      openChecks++;
    }
  }
  if (records.length === 0) return { status: 'not-checked', reason: 'no run records were found' };
  if (unreadable.length === records.length) return { status: 'not-checked', reason: 'no run record could be read' };
  const openChecksNote = 'a hint: found by their wording, so some may be missed or not be open';
  return { status: 'ok', items, figures: { records: records.length, lessons, openChecks, openChecksNote, unreadable } };
}
