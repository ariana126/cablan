// A run record's format and what a refresh may change in it (design: docs/superpowers/specs/2026-12-27-run-records-design.md).
// Pure: run-record.mjs reads the files and the figures, and writes what this renders.

const PLACEHOLDERS = {
  lessons: '_To write: where the spec or plan was wrong, what CI caught that reviews missed, suggested changes. At most 20 lines, or "None"._',
  notes: '_To write: concerns and departures from the plan, quoted from the task reports, or "None"._',
};
const NO_LEDGER = '_No ledger was found._\n';
// Notes and ledgers may quote the heading, so this line under it is what says where the ledger starts.
const LEDGER_MARKER = '<!-- ledger -->';

/** A header value: plain words as they are, anything else as JSON. */
const written = (value) => (typeof value === 'string' && /^[\w./:-]+$/.test(value) ? value : JSON.stringify(value));

/** The reverse, forgiving a value typed by hand: what isn't JSON is the text as it is. */
function read(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** `agents` is a block of `name: {…}` lines and `ci` one of `- {…}` lines; either may be 'unknown'. */
function renderField([key, value]) {
  if (key === 'agents' && typeof value === 'object' && Object.keys(value).length > 0) {
    return [`${key}:`, ...Object.entries(value).map(([name, entry]) => `  ${name}: ${written(entry)}`)].join('\n');
  }
  if (key === 'ci' && Array.isArray(value) && value.length > 0) {
    return [`${key}:`, ...value.map((entry) => `  - ${written(entry)}`)].join('\n');
  }
  return `${key}: ${written(value)}`;
}

function parseHeader(text) {
  const header = {};
  // The key whose value is the block of indented lines below it.
  let block;
  for (const line of text.split('\n').filter((l) => l.trim() !== '')) {
    const field = /^([\w-]+):(?:\s+(.*?))?\s*$/.exec(line);
    if (field) {
      const [, key, value] = field;
      block = value ? undefined : key;
      header[key] = value ? read(value) : undefined;
      continue;
    }
    const item = /^\s+-\s+(.*?)\s*$/.exec(line);
    const entry = item ? null : /^\s+(.+?):\s+(.*?)\s*$/.exec(line);
    if (block && item) (header[block] ??= []).push(read(item[1]));
    else if (block && entry) (header[block] ??= {})[entry[1]] = read(entry[2]);
    else throw new Error(`can't read the header line "${line}"`);
  }
  for (const key of Object.keys(header)) header[key] ??= 'unknown';
  return header;
}

/** The text before the `## <title>` line and the text after it. */
function cut(text, title) {
  const heading = new RegExp(`^## ${title}[ \\t]*$`, 'm').exec(text);
  if (!heading) throw new Error(`no "## ${title}" section`);
  return [text.slice(0, heading.index), text.slice(heading.index + heading[0].length + 1)];
}

/** The notes and the ledger, told apart by the first marker line and the heading right above it. */
function cutAtLedger(text) {
  const marker = new RegExp(`^## Ledger[ \\t]*\n${LEDGER_MARKER}$`, 'm').exec(text);
  const first = new RegExp(`^${LEDGER_MARKER}$`, 'm').exec(text);
  if (!marker || first.index < marker.index) throw new Error(`no "## Ledger" section with its ${LEDGER_MARKER} line`);
  return [text.slice(0, marker.index), text.slice(marker.index + marker[0].length + 1)];
}

const trimmed = (section) => section.replace(/^\n+|\s+$/g, '');

/**
 * The parts of a record's text. Throws when the header or a section is missing: what couldn't be
 * found couldn't be written back. The ledger is everything under its heading, verbatim.
 */
export function parseRecord(text) {
  const header = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!header) throw new Error('no header');
  const [aboveLessons, fromLessons] = cut(text.slice(header[0].length), 'Lessons');
  const [lessons, fromNotes] = cut(fromLessons, 'Notes from the tasks');
  const [notes, ledger] = cutAtLedger(fromNotes);
  return {
    header: parseHeader(header[1]),
    // What was written by hand above the first section, without the title, which is rendered anew.
    intro: trimmed(aboveLessons.replace(/^# Run: .*$/m, '')),
    lessons: trimmed(lessons),
    notes: trimmed(notes),
    ledger: ledger.replace(/^\n/, ''),
  };
}

export function renderRecord({ header, intro = '', lessons, notes, ledger }) {
  return [
    '---',
    ...Object.entries(header).map(renderField),
    '---',
    '',
    `# Run: ${header.feature}`,
    '',
    ...(intro ? [intro, ''] : []),
    '## Lessons',
    '',
    lessons,
    '',
    '## Notes from the tasks',
    '',
    notes,
    '',
    '## Ledger',
    LEDGER_MARKER,
    '',
    ledger,
  ].join('\n');
}

/** `next`, unless it is 'unknown' and `saved` is not. */
function keep(saved, next, name, warnings) {
  if (next !== 'unknown' || saved === undefined || saved === 'unknown') return next;
  warnings.push(`kept the saved ${name}: unknown now`);
  return saved;
}

/** `keep` for each field of an agent type or a CI run. */
function keepFields(saved, next, name, warnings) {
  return Object.fromEntries(
    Object.entries(next).map(([field, value]) => [field, keep(saved?.[field], value, `${field} of ${name}`, warnings)]),
  );
}

/** Field by field over the new list of agent types; only 'unknown' keeps the saved list as a whole. */
function keepAgents(saved, next, warnings) {
  if (next === 'unknown') return keep(saved, next, 'agents', warnings);
  return Object.fromEntries(
    Object.entries(next).map(([type, entry]) => [type, keepFields(saved?.[type], entry, type, warnings)]),
  );
}

/** As `keepAgents`, matching a run by its ID. */
function keepRuns(saved, next, warnings) {
  if (next === 'unknown') return keep(saved, next, 'ci', warnings);
  const before = new Map(Array.isArray(saved) ? saved.map((run) => [run.run, run]) : []);
  return next.map((run) => keepFields(before.get(run.run), run, `CI run ${run.run}`, warnings));
}

/** The workspace's ledger (null when there is none), unless the saved one had text removed from it. */
function keepLedger(saved, next, warnings) {
  if (saved?.includes('[removed]')) {
    if (next !== null) warnings.push('kept the saved ledger: it has [removed] in it');
    return saved;
  }
  if (next !== null) return next;
  if (saved && saved !== NO_LEDGER) return saved;
  warnings.push('no ledger was found');
  return NO_LEDGER;
}

/** Whether the saved figures and the new ones are of the same branches, so that fewer means a source expired. */
function sameBranches(saved, next) {
  const names = (branches) => JSON.stringify([...new Set(branches)].sort());
  return Array.isArray(saved) && names(saved) === names(next);
}

/** `agents`, but with the saved entry of each agent type that has shrunk or is gone. */
function unshrunkAgents(saved, agents, warnings) {
  if (typeof saved !== 'object' || typeof agents !== 'object') return agents;
  const result = { ...agents };
  for (const [type, entry] of Object.entries(saved)) {
    const next = agents[type];
    // A figure that is 'unknown' is never less: `keep` has seen to it.
    if (next && !(next.dispatches < entry.dispatches || next.output_tokens < entry.output_tokens)) continue;
    result[type] = entry;
    warnings.push(`kept the saved figures of ${type}: the transcripts now show less`);
  }
  return result;
}

/** `runs` with the saved ones GitHub no longer lists, oldest first: run IDs increase over time. */
function unshrunkRuns(saved, runs, warnings) {
  if (!Array.isArray(saved) || !Array.isArray(runs)) return runs;
  const listed = new Set(runs.map((run) => run.run));
  const gone = saved.filter((run) => !listed.has(run.run));
  if (gone.length === 0) return runs;
  warnings.push(`kept ${gone.length} saved CI runs that GitHub no longer lists`);
  return [...runs, ...gone].sort((a, b) => a.run - b.run);
}

/** The saved time when `outside` says it lies beyond the new one. */
function unshrunkTime(saved, next, outside, name, warnings) {
  if (saved === undefined || saved === 'unknown' || !outside(saved, next)) return next;
  warnings.push(`kept the saved ${name}: the transcripts now show less`);
  return saved;
}

/**
 * The record after a run of the script: `previous` is the parsed record, or null for a new one, and
 * `figures` what the script found. What is written by hand stays as it is.
 */
export function refreshRecord(previous, figures) {
  const warnings = [];
  const old = previous?.header ?? {};
  let started = keep(old.started, figures.started, 'started', warnings);
  let ended = keep(old.ended, figures.ended, 'ended', warnings);
  let agents = keepAgents(old.agents, figures.agents, warnings);
  let ci = keepRuns(old.ci, figures.ci, warnings);
  // With other branches someone has corrected the list, and the new figures may well be smaller.
  if (sameBranches(old.branches, figures.branches)) {
    started = unshrunkTime(old.started, started, (a, b) => a < b, 'started', warnings);
    ended = unshrunkTime(old.ended, ended, (a, b) => a > b, 'ended', warnings);
    agents = unshrunkAgents(old.agents, agents, warnings);
    ci = unshrunkRuns(old.ci, ci, warnings);
  }
  const header = {
    ...old,
    schema: 1,
    feature: figures.feature,
    spec: figures.spec,
    plan: figures.plan,
    issues: old.issues ?? [],
    branches: figures.branches,
    outcome: old.outcome ?? 'unknown',
    started,
    ended,
    agents,
    ci,
    fix_rounds: old.fix_rounds ?? 'unknown',
  };
  const record = {
    header,
    intro: previous?.intro ?? '',
    lessons: previous?.lessons ?? PLACEHOLDERS.lessons,
    notes: previous?.notes ?? PLACEHOLDERS.notes,
    ledger: keepLedger(previous?.ledger, figures.ledger, warnings),
  };
  return { record, warnings };
}

/** The file name of the plan's spec among `specFiles`, or 'none'. */
export function findSpec(planText, planName, specFiles) {
  const links = (text) => [...text.matchAll(/specs\/([\w.-]+\.md)/g)].map((m) => m[1]);
  const exists = (file) => specFiles.includes(file);
  const [onSpecLine] = planText.split('\n').filter((line) => line.includes('Spec')).flatMap(links);
  if (exists(onSpecLine)) return onSpecLine;
  if (exists(`${planName}-design.md`)) return `${planName}-design.md`;
  return links(planText).find(exists) ?? 'none';
}
