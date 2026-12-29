// How a maintenance round's facts are put together and told to the agent that writes the report (design:
// docs/superpowers/specs/2026-12-28-maintenance-report-design.md). Pure; collect.mjs reads and writes the files.
import { notChecked } from './check-result.mjs';

const FIRST_PERIOD_DAYS = 30;
const ROUND = /^(\d{4}-\d{2}-\d{2})(?:-(\d+))?$/;
// These two have no items, so a total of 0 would read as "nothing found".
const FIGURES_ONLY = ['sessions', 'docs-due'];

/** The rounds among `names`, the oldest first: by date, then by number, so -10 comes after -9. */
export function roundsInOrder(names) {
  const rounds = names.map((name) => ROUND.exec(name)).filter(Boolean);
  rounds.sort((a, b) => a[1].localeCompare(b[1]) || Number(a[2] ?? 1) - Number(b[2] ?? 1));
  return rounds.map(([name]) => name);
}

export const newestRound = (names) => roundsInOrder(names).at(-1);

/** The facts of a round's file. Throws, in words that are safe to publish, when a round can't be compared with it. */
export function parseFacts(text) {
  let facts;
  try {
    facts = JSON.parse(text);
  } catch {
    throw new Error('the facts are not whole JSON');
  }
  const usable = facts?.schema === 1 && facts.checks && /^\d{4}-\d{2}-\d{2}$/.test(facts.date);
  if (!usable) throw new Error('the facts are not in the format of a maintenance round');
  return facts;
}

/** The first day of the period: the previous round's, or 30 days before `today`. Dates are ISO dates in UTC. */
export function periodStart(previous, today) {
  if (previous) return previous.date;
  return new Date(Date.parse(today) - FIRST_PERIOD_DAYS * 24 * 60 * 60_000).toISOString().slice(0, 10);
}

/**
 * Runs each reader, { names, read }, and returns a result for every name. `read` gives an object with a
 * result per name. When it throws, or leaves a name out, that check is 'not-checked'; `onError` gets the
 * error, whose text is never part of the result.
 */
export async function gatherChecks(readers, onError = () => {}) {
  const checks = {};
  for (const { names, read } of readers) {
    let results = {};
    let failure;
    try {
      results = (await read()) ?? {};
    } catch (error) {
      failure = error;
      onError(error);
    }
    for (const name of names) {
      checks[name] = results[name]?.status ? results[name] : notChecked(failure, 'its script stopped with an error');
    }
  }
  return checks;
}

/** When each document was last due: the ones of `docsDue`, the check's result, in `round`; the others as before. */
export function docsCheckedBy(round, docsDue, previous) {
  const { changedFolders = [], others = [], adrs = [] } = docsDue.figures ?? {};
  const due = [...changedFolders, ...others, ...adrs].map((path) => [path, round]);
  return { ...previous?.docsChecked, ...Object.fromEntries(due) };
}

const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;
const oneLine = (text) => text.replace(/\s+/g, ' ').trim();
const itemLine = ({ id, title, place }) => `${id}: ${oneLine(title)} [${place}]`;

/** What a check that ran couldn't read. */
function partsNotChecked(checks) {
  const figuresOf = (name) => checks[name]?.figures ?? {};
  const lines = [];
  for (const { what, reason } of figuresOf('disk').notMeasured ?? []) lines.push(`disk, ${what.trim()}: ${reason}`);
  for (const { run, attempt } of figuresOf('ci').unreadJobs ?? [])
    lines.push(`ci: the jobs of run ${run}, attempt ${attempt}, couldn't be read`);
  for (const { record, reason } of figuresOf('lessons').unreadable ?? []) lines.push(`lessons, ${record}: ${reason}`);
  const partly = figuresOf('security-code').filesPartlyRead;
  if (partly) lines.push(`security-code: ${plural(partly, 'file')} ${partly === 1 ? 'was' : 'were'} only partly read`);
  const transcripts = figuresOf('sessions').totals?.filesUnreadable;
  if (transcripts) lines.push(`sessions: ${plural(transcripts, 'transcript')} couldn't be read`);
  return lines;
}

/** What the round found, in short, as text. `comparison` is that of compareRounds; the full lists stay in the facts. */
export function summary({ path, previous, facts, comparison, dismissedIds }) {
  const dismissed = new Set(dismissedIds);
  const checks = Object.entries(facts.checks);
  const failed = checks.filter(([, result]) => result.status !== 'ok');
  const { baseline, baselines } = comparison;
  const changes = baseline
    ? 'baseline'
    : `${comparison.new.length} new, ${comparison.gone.length} gone, ${comparison.open.length} open`;

  const lines = [
    `round: ${facts.round}`,
    `facts: ${path}`,
    `compared with: ${previous?.round ?? 'nothing, this round is the baseline'}`,
    `period: since ${facts.since}`,
    `counts: ${changes}, ${plural(failed.length, 'check')} not checked`,
  ];
  const section = (title, entries) => {
    if (entries.length) lines.push('', title, ...entries.map((entry) => `  ${entry}`));
  };

  section('New', comparison.new.map(itemLine));
  section('Gone', comparison.gone.map(itemLine));
  section(
    'Not checked',
    failed.map(([name, { reason, lastItems = [] }]) => {
      const kept = lastItems.filter((item) => !dismissed.has(item.id)).length;
      return `${name}: ${reason}${kept ? ` (${plural(kept, 'earlier item')}, neither open nor gone)` : ''}`;
    }),
  );
  section('Partly not checked', partsNotChecked(facts.checks));
  section(
    baseline ? 'Totals' : 'Totals of the checks that ran for the first time',
    baselines.map((name) => {
      if (FIGURES_ONLY.includes(name)) return `${name}: figures only, in the facts`;
      return `${name}: ${plural(facts.checks[name].items.filter((item) => !dismissed.has(item.id)).length, 'item')}`;
    }),
  );
  return lines.join('\n');
}
