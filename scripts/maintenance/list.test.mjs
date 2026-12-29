import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dismissFinding, listFindings } from './list.mjs';

const row = (id, status = 'open') => ({ id, check: 'docs', title: `row ${id}`, place: 'a.md', firstReport: '2026-12-26', status });
const item = (id, check = 'disk') => ({ id, check, title: `item ${id}`, place: `${id}.ts` });
const factsOf = (checks) => ({ schema: 1, round: '2027-01-02-10', date: '2027-01-02', checks });
const facts = factsOf({
  disk: { status: 'ok', items: [item('disk-1'), item('disk-2'), item('disk-3')], figures: {} },
  ci: { status: 'not-checked', reason: 'x', lastItems: [item('ci-1', 'ci')] },
});
const report = (needs, rest = '') => `## Needs you\n\n${needs}\n\n## Details\n\n${rest}\n`;
// The oldest first, as roundsInOrder gives them.
const roundsWith = (text, older = '') => [
  { round: '2027-01-02-2', text: older },
  { round: '2027-01-02-10', text },
];
const list = (text, rows = [], older) => listFindings({ reports: roundsWith(text, older), facts, findings: rows });

test('without a report every list is empty', () => {
  assert.deepEqual(listFindings({ reports: [], facts: null, findings: [row('docs-a')] }), {
    schema: 1,
    reports: [],
    needsYou: [],
    findings: [],
  });
});

test('the reports are the newest first, with their paths', () => {
  assert.deepEqual(list(report('Nothing.')).reports, [
    { round: '2027-01-02-10', path: 'docs/maintenance/reports/2027-01-02-10.md' },
    { round: '2027-01-02-2', path: 'docs/maintenance/reports/2027-01-02-2.md' },
  ]);
});

test('the findings are the open rows, then the items that the newest report names', () => {
  const text = report('Nothing.', 'See `ci-1`, `disk-2` and `docs-a`.');
  const { findings } = list(text, [row('docs-a'), row('docs-b', 'gone'), row('docs-c', 'dismissed')], 'disk-2, disk-3');
  assert.deepEqual(findings, [
    { id: 'docs-a', check: 'docs', title: 'row docs-a', place: 'a.md', firstReport: '2026-12-26' },
    { ...item('ci-1', 'ci'), firstReport: '2027-01-02-10' },
    { ...item('disk-2'), firstReport: '2027-01-02-2' },
  ]);
});

test('a dismissed or gone row decides over the facts', () => {
  const text = report('Nothing.', 'disk-1, disk-2 and disk-3');
  const { findings } = list(text, [row('disk-1', 'dismissed'), row('disk-2', 'gone')]);
  assert.deepEqual(findings.map(({ id }) => id), ['disk-3']);
});

test('"Needs you" keeps its order and only the IDs that are findings', () => {
  const text = report('1. **B.** `disk-2` and `disk-1`.\n2. **A** (`docs-a`). Text.\n3. **None.** No ID.');
  assert.deepEqual(list(text, [row('disk-1', 'dismissed'), row('docs-a')]).needsYou, [
    { title: 'B.', text: '`disk-2` and `disk-1`.', ids: ['disk-2'] },
    { title: 'A', text: 'Text.', ids: ['docs-a'] },
    { title: 'None.', text: 'No ID.', ids: [] },
  ]);
});

test('an item whose IDs are all dismissed or gone is left out', () => {
  const text = report('1. **A** (`disk-1`, `docs-a`).\n2. **B** (`disk-2`).');
  const { needsYou } = list(text, [row('disk-1', 'dismissed'), row('docs-a', 'gone')]);
  assert.deepEqual(needsYou.map(({ title }) => title), ['B']);
});

test('what would be left out silently is refused', () => {
  assert.throws(() => list('# Report\n'), /2027-01-02-10\.md.*"## Needs you"/);
  assert.throws(() => list(`${report('Nothing.')}${report('1. More')}`), /"## Needs you".*2 times/);
  assert.throws(() => list(report('1. One\n\nA paragraph.')), /line 5 /);
  assert.throws(() => list(report('1. One (`disk-9`, `docs-x`).')), /disk-9, docs-x/);
  assert.throws(() => listFindings({ reports: roundsWith(report('Nothing.')), facts: null, findings: [] }), /no facts/);
});

const dismiss = (id, rows, older) =>
  dismissFinding(id, { reports: roundsWith(report('Nothing.', 'disk-2'), older), facts, findings: rows });

test('dismissing a row changes only its status, also of one that is gone', () => {
  const rows = [row('docs-a'), row('docs-b', 'gone')];
  assert.deepEqual(dismiss('docs-a', rows), [row('docs-a', 'dismissed'), rows[1]]);
  assert.deepEqual(dismiss('docs-b', rows), [rows[0], row('docs-b', 'dismissed')]);
  assert.deepEqual(rows, [row('docs-a'), row('docs-b', 'gone')]);
});

test("dismissing a script's item adds a row with the first report that names it, or the newest", () => {
  const added = (each, firstReport) => ({ ...each, firstReport, status: 'dismissed' });
  assert.deepEqual(dismiss('disk-2', [row('docs-a')], 'disk-2'), [row('docs-a'), added(item('disk-2'), '2027-01-02-2')]);
  assert.deepEqual(dismiss('disk-3', []), [added(item('disk-3'), '2027-01-02-10')]);
  assert.deepEqual(dismiss('ci-1', []), [added(item('ci-1', 'ci'), '2027-01-02-10')]);
});

test('a finding that is dismissed already gives no rows', () => {
  assert.equal(dismiss('disk-2', [row('disk-2', 'dismissed')]), null);
});

test('an ID that nothing has is refused, also the start of one', () => {
  for (const id of ['disk-9', 'disk', 'docs-', 'constructor']) assert.throws(() => dismiss(id, [row('docs-a')]), /no finding/, id);
});
