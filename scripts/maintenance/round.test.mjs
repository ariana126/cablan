import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Unusable } from './check-result.mjs';
import { compareRounds } from './facts.mjs';
import { docsCheckedBy, gatherChecks, newestRound, parseFacts, periodStart, roundsInOrder, summary } from './round.mjs';

const item = (id, check, title = `title ${id}`) => ({ id, check, title, place: `${id}.ts` });
const ok = (items = [], figures = {}) => ({ status: 'ok', items, figures });
const factsOf = (checks, extra = {}) => ({
  schema: 1,
  round: '2027-01-02',
  date: '2027-01-02',
  since: '2026-12-26',
  checks,
  docsChecked: {},
  ...extra,
});
const print = (previous, facts, dismissedIds = []) =>
  summary({
    path: `docs/maintenance/facts/${facts.round}.json`,
    previous,
    facts,
    comparison: compareRounds(previous, facts, dismissedIds),
    dismissedIds,
  });

test('the newest round is by date, then by number', () => {
  assert.equal(newestRound(['2027-01-02-9', '2027-01-02-10', '2027-01-02', '2026-12-26-11']), '2027-01-02-10');
  assert.equal(newestRound(['2027-01-02-2', '2027-01-09']), '2027-01-09');
  assert.equal(newestRound(['README', '2027-01-02-old']), undefined);
});

test('rounds are in order, the oldest first, without what is no round', () => {
  assert.deepEqual(roundsInOrder(['2027-01-02-10', 'README', '2027-01-02-2', '2027-01-02', '2026-12-26']), [
    '2026-12-26',
    '2027-01-02',
    '2027-01-02-2',
    '2027-01-02-10',
  ]);
});

test('the period starts at the previous round, or 30 days ago', () => {
  assert.equal(periodStart(factsOf({}), '2027-01-09'), '2027-01-02');
  assert.equal(periodStart(null, '2027-01-09'), '2026-12-10');
});

test('facts that would be a wrong baseline are refused, without quoting them', () => {
  const facts = factsOf({ ci: ok() });
  assert.deepEqual(parseFacts(JSON.stringify(facts)), facts);
  const broken = [
    '{"schema": 1, "hunter2',
    'null',
    JSON.stringify({ ...facts, schema: 2 }),
    JSON.stringify({ ...facts, checks: undefined }),
    JSON.stringify({ ...facts, date: 'hunter2' }),
  ];
  for (const text of broken) {
    assert.throws(
      () => parseFacts(text),
      (error) => /facts/.test(error.message) && !/hunter2/.test(error.message),
    );
  }
});

test('a reader that throws leaves its checks not checked, and the others go on', async () => {
  const errors = [];
  const checks = await gatherChecks(
    [
      {
        names: ['a', 'b'],
        read: () => {
          throw new Error('cannot open /home/someone/secret');
        },
      },
      {
        names: ['c'],
        read: async () => {
          throw new Unusable('no network');
        },
      },
      { names: ['d', 'e'], read: async () => ({ d: ok([item('x', 'd')]) }) },
      { names: ['f'], read: () => undefined },
    ],
    (error) => errors.push(error),
  );
  assert.deepEqual(Object.keys(checks), ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.deepEqual(checks.d, ok([item('x', 'd')]));
  assert.equal(checks.c.reason, 'no network');
  for (const name of ['a', 'b', 'c', 'e', 'f']) assert.equal(checks[name].status, 'not-checked', name);
  assert.doesNotMatch(JSON.stringify(checks), /someone/);
  assert.equal(errors.length, 2);
});

test('the documents due are marked with this round, and the others keep theirs', () => {
  const previous = factsOf({}, { docsChecked: { 'CLAUDE.md': '2026-12-26', 'b/CLAUDE.md': '2026-12-19' } });
  const due = ok([], { changedFolders: ['CLAUDE.md'], others: ['c/CLAUDE.md'], adrs: ['docs/adrs/0001-a.md'] });
  assert.deepEqual(docsCheckedBy('2027-01-09', due, previous), {
    'CLAUDE.md': '2027-01-09',
    'b/CLAUDE.md': '2026-12-19',
    'c/CLAUDE.md': '2027-01-09',
    'docs/adrs/0001-a.md': '2027-01-09',
  });
  const failed = { status: 'not-checked', reason: 'x' };
  assert.deepEqual(docsCheckedBy('2027-01-09', failed, previous), previous.docsChecked);
  assert.deepEqual(docsCheckedBy('2027-01-09', failed, null), {});
});

test('a later round prints its counts, what is new and gone, and what was not checked', () => {
  const previous = factsOf(
    { disk: ok([item('old', 'disk'), item('kept', 'disk')]), ci: ok([item('flaky', 'ci')]) },
    { round: '2026-12-26', date: '2026-12-26' },
  );
  const facts = factsOf({
    disk: ok([item('kept', 'disk'), item('fresh', 'disk', 'two\nlines')], {
      notMeasured: [{ what: 'docker volume sizes', reason: 'stopped after its 60 seconds' }],
    }),
    ci: { status: 'not-checked', reason: 'no network', lastItems: [item('flaky', 'ci')] },
  });
  const text = print(previous, facts);
  assert.match(text, /^round: 2027-01-02$/m);
  assert.match(text, /^facts: docs\/maintenance\/facts\/2027-01-02\.json$/m);
  assert.match(text, /^compared with: 2026-12-26$/m);
  assert.match(text, /^counts: 1 new, 1 gone, 1 open, 1 check not checked$/m);
  assert.match(text, /^ {2}fresh: two lines \[fresh\.ts\]$/m);
  assert.match(text, /^ {2}old: title old \[old\.ts\]$/m);
  assert.match(text, /^ {2}ci: no network \(1 earlier item, neither open nor gone\)$/m);
  assert.match(text, /^ {2}disk, docker volume sizes: stopped after its 60 seconds$/m);
  assert.doesNotMatch(text, /title kept/);
});

test('unread CI jobs, run records and other partly read inputs are named', () => {
  const facts = factsOf({
    ci: ok([], { unreadJobs: [{ run: 12, attempt: 2 }] }),
    lessons: ok([], { unreadable: [{ record: 'a.md', reason: 'it has no "What to change" part' }] }),
    'security-code': ok([], { filesPartlyRead: 3 }),
    sessions: ok([], { totals: { filesUnreadable: 1, unreadableMessages: 0 } }),
  });
  const text = print(factsOf(facts.checks), facts);
  assert.match(text, /^ {2}ci: the jobs of run 12, attempt 2, couldn't be read$/m);
  assert.match(text, /^ {2}lessons, a\.md: it has no "What to change" part$/m);
  assert.match(text, /^ {2}security-code: 3 files were only partly read$/m);
  assert.match(text, /^ {2}sessions: 1 transcript couldn't be read$/m);
});

test('a baseline prints totals per check without the dismissed items', () => {
  const facts = factsOf({
    disk: ok([item('a', 'disk'), item('b', 'disk')]),
    ci: { status: 'not-checked', reason: 'no network' },
    sessions: ok(),
  });
  const text = print(null, facts, ['a', 'not-found-this-round']);
  assert.match(text, /^compared with: nothing, this round is the baseline$/m);
  assert.match(text, /^counts: baseline, 1 check not checked$/m);
  assert.match(text, /^ {2}disk: 1 item$/m);
  assert.match(text, /^ {2}ci: no network$/m);
  assert.doesNotMatch(text, /title|^New|^Gone/m);
});

test('a check that ran for the first time prints its total in a later round', () => {
  const previous = factsOf({ disk: ok(), ci: { status: 'not-checked', reason: 'x' } }, { round: '2026-12-26' });
  const text = print(previous, factsOf({ disk: ok(), ci: ok([item('a', 'ci')]) }));
  assert.match(text, /^counts: 0 new, 0 gone, 0 open, 0 checks not checked$/m);
  assert.match(text, /^ {2}ci: 1 item$/m);
  assert.doesNotMatch(text, /^ {2}disk: /m);
});
