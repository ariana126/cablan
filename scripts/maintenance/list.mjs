// The maintenance findings as `make maintenance-findings` prints them, and the dismissal of one (design:
// docs/superpowers/specs/2026-12-29-maintenance-findings-commands-design.md). Pure; run-findings.mjs reads and writes
// the files. `reports` is every report as { round, text }, the oldest first, `facts` are those of the newest one,
// null when there are none, and `findings` are the rows of findings.md.
import { itemsIn } from './facts.mjs';
import { idsNamedIn, knownIdsOf, linesOf, NEEDS_YOU, needsYou, titleAndText, unknownIds } from './report.mjs';
import { REPORTS } from './round-files.mjs';

const pathOf = ({ round }) => `${REPORTS}/${round}.md`;

/** A script's item as a finding, with the oldest report that names it, or the newest when none does. */
function findingOf({ id, check, title, place }, reports) {
  const first = reports.find(({ text }) => idsNamedIn(text, [id]).length) ?? reports.at(-1);
  return { id, check, title, place, firstReport: first.round };
}

/** The items under "Needs you". Throws rather than leave out a line or an ID. */
function needsYouItems(report, facts, findings) {
  const refuse = (problem) => {
    throw new Error(`${pathOf(report)}: ${problem}`);
  };
  const count = linesOf(report.text).filter((line) => line === NEEDS_YOU).length;
  if (count !== 1) refuse(`the part "${NEEDS_YOU}" is there ${count} times, not once`);
  const { items, strayLine } = needsYou(report.text);
  if (strayLine) refuse(`line ${strayLine} is not part of a numbered item of "${NEEDS_YOU}"`);
  const unknown = unknownIds(items, facts, findings);
  if (unknown.length) {
    refuse(`"${NEEDS_YOU}" names ${unknown.join(', ')}, which neither findings.md nor the facts know`);
  }
  return items;
}

/** Everything that is open. Throws when something can't be told. */
export function listFindings({ reports, facts, findings }) {
  const newest = reports.at(-1);
  if (!newest) return { schema: 1, reports: [], needsYou: [], findings: [] };
  if (!facts) throw new Error(`there are no facts for the newest report, ${newest.round}`);

  const rows = new Set(findings.map(({ id }) => id));
  const items = new Map(itemsIn(facts).map((item) => [item.id, item]));
  const open = [
    ...findings.filter(({ status }) => status === 'open').map(({ status, ...finding }) => finding),
    ...idsNamedIn(newest.text, items.keys())
      .filter((id) => !rows.has(id))
      .map((id) => findingOf(items.get(id), reports)),
  ];

  const known = knownIdsOf(facts, findings);
  const openIds = new Set(open.map(({ id }) => id));
  const needs = needsYouItems(newest, facts, findings).flatMap((item) => {
    const named = idsNamedIn(item, known);
    const ids = named.filter((id) => openIds.has(id));
    return named.length && !ids.length ? [] : [{ ...titleAndText(item, known), ids }];
  });
  return {
    schema: 1,
    reports: reports.map((report) => ({ round: report.round, path: pathOf(report) })).reverse(),
    needsYou: needs,
    findings: open,
  };
}

/** The rows with the finding `id` dismissed, or null when it already was. Throws when nothing has that ID. */
export function dismissFinding(id, { reports, facts, findings }) {
  const row = findings.find((finding) => finding.id === id);
  if (row?.status === 'dismissed') return null;
  if (row) return findings.map((finding) => (finding === row ? { ...row, status: 'dismissed' } : finding));
  const item = facts && itemsIn(facts).find((each) => each.id === id);
  if (!item) throw new Error(`no finding has the ID ${id}`);
  return [...findings, { ...findingOf(item, reports), status: 'dismissed' }];
}
