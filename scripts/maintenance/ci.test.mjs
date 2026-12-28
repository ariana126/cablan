import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCi } from './ci.mjs';

const run = (databaseId, conclusion, rest = {}) => ({
  databaseId,
  workflowName: 'CI',
  displayTitle: 'CI',
  headSha: 'aaa',
  attempt: 1,
  status: 'completed',
  conclusion,
  createdAt: `2026-01-10T10:00:${String(databaseId).padStart(2, '0')}Z`,
  ...rest,
});
const jobs = (id, results, attempt = 1) => ({
  run: id,
  attempt,
  jobs: results && Object.entries(results).map(([name, conclusion]) => ({ name, conclusion })),
});
const parse = (runs, jobLists, since = '2026-01-01') => parseCi(JSON.stringify({ runs, jobs: jobLists }), since);

test('ci counts failed runs by job, the shards of one job as one', () => {
  const { status, items, figures } = parse(
    [
      run(1, 'failure'),
      run(2, 'failure', { headSha: 'bbb' }),
      run(3, 'success', { headSha: 'ccc' }),
      run(4, 'cancelled'),
    ],
    [
      jobs(1, { 'Tests (shard 1/2)': 'failure', 'Tests (shard 2/2)': 'failure', Tests: 'failure', Lint: 'success' }),
      jobs(2, { 'CI / Lint': 'failure', Tests: 'skipped' }),
    ],
  );
  assert.equal(status, 'ok');
  assert.deepEqual(items, []);
  const { flakyNote, ...counted } = figures;
  assert.match(flakyNote, /30 days/);
  assert.deepEqual(counted, {
    runs: 4,
    failedRuns: 2,
    failedJobs: { Lint: 1, Tests: 1 },
    flaky: [],
    unreadJobs: [],
  });
});

test('ci finds a job that failed and then passed on the same commit', () => {
  const { items, figures } = parse(
    [run(2, 'success'), run(1, 'failure'), run(3, 'success', { headSha: 'bbb' })],
    [jobs(2, { Lint: 'success', Tests: 'success' }), jobs(1, { Lint: 'success', Tests: 'failure' })],
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].place, 'Tests');
  assert.match(items[0].title, /failed, then passed on the same commit, once/);
  assert.deepEqual(figures.flaky, [{ job: 'Tests', commit: 'aaa', failedRun: 1, passedRun: 2 }]);
});

test('ci finds a job that passed on a later attempt of one run', () => {
  const { items, figures } = parse(
    [run(1, 'success', { attempt: 2 })],
    [jobs(1, { Tests: 'success' }, 2), jobs(1, { Tests: 'failure' }, 1)],
  );
  assert.equal(items.length, 1);
  assert.equal(figures.failedRuns, 1);
});

test('ci does not call a job flaky when it passed first, on another commit, or on other areas', () => {
  const scoped = (areas) => ({ workflowName: 'CI (scoped)', displayTitle: `areas: ${areas}` });
  assert.deepEqual(
    parse([run(1, 'success'), run(2, 'failure')], [jobs(1, { T: 'success' }), jobs(2, { T: 'failure' })]).items,
    [],
  );
  assert.deepEqual(
    parse(
      [run(1, 'failure'), run(2, 'success', { headSha: 'b' })],
      [jobs(1, { T: 'failure' }), jobs(2, { T: 'success' })],
    ).items,
    [],
  );
  const acceptance = 'Run acceptance tests';
  const twice = (one, other) =>
    parse(
      [run(1, 'failure', one), run(2, 'success', other)],
      [jobs(1, { [acceptance]: 'failure' }), jobs(2, { [`CI / ${acceptance}`]: 'success' })],
    ).items.length;
  assert.deepEqual(
    parse(
      [run(1, 'failure'), run(2, 'success')],
      [jobs(1, { 'Check the selection': 'failure' }), jobs(2, { 'Check the selection': 'success' })],
    ).items,
    [],
  );
  assert.equal(twice({}, scoped('home')), 0);
  assert.equal(twice(scoped('home'), scoped('finance')), 0);
  assert.equal(twice(scoped('home'), scoped('home')), 1);
});

test('ci counts only the runs of the period, and finds flaky jobs in the older ones too', () => {
  const old = { createdAt: '2026-01-09T23:59:59Z', headSha: 'old' };
  const { items, figures } = parse(
    [run(1, 'failure', old), run(2, 'success', old), run(3, 'failure'), run(4, 'success', { headSha: 'b' })],
    [jobs(1, { T: 'failure', Lint: 'failure' }), jobs(2, { T: 'success' }), jobs(3, { T: 'failure' })],
    '2026-01-10',
  );
  assert.deepEqual(
    items.map((item) => item.place),
    ['T'],
  );
  assert.deepEqual([figures.runs, figures.failedRuns, figures.failedJobs], [2, 1, { T: 1 }]);
});

test('ci names an unread job of an older run too, since a flaky job may hide in it', () => {
  const old = { createdAt: '2026-01-02T10:00:00Z' };
  const { figures } = parse(
    [run(1, 'failure', old), run(2, 'failure')],
    [jobs(1, null), jobs(2, { T: 'failure' })],
    '2026-01-10',
  );
  assert.deepEqual(figures.unreadJobs, [{ run: 1, attempt: 1 }]);
});

test('ci keeps the ID of a flaky job when it happens again', () => {
  const once = parse([run(1, 'failure'), run(2, 'success')], [jobs(1, { T: 'failure' }), jobs(2, { T: 'success' })]);
  const again = parse(
    [run(5, 'failure', { headSha: 'z' }), run(6, 'success', { headSha: 'z' })],
    [jobs(5, { T: 'failure' }), jobs(6, { T: 'success' })],
  );
  assert.equal(once.items[0].id, again.items[0].id);
});

test('ci names every attempt whose jobs could not be read, however its run ended', () => {
  const unread = (runs, jobLists) => {
    const { status, figures } = parse(runs, jobLists);
    assert.equal(status, 'ok');
    return figures.unreadJobs;
  };
  const again = (conclusion) => [run(1, conclusion, { attempt: 2 })];
  assert.deepEqual(unread(again('success'), [jobs(1, null, 1), jobs(1, { T: 'success' }, 2)]), [
    { run: 1, attempt: 1 },
  ]);
  assert.deepEqual(unread(again('failure'), [jobs(1, null, 1), jobs(1, { T: 'failure' }, 2)]), [
    { run: 1, attempt: 1 },
  ]);
  assert.deepEqual(unread([run(1, 'failure'), run(2, 'success')], [jobs(1, { T: 'failure' }), jobs(2, null)]), [
    { run: 2, attempt: 1 },
  ]);
  // A failed run that nobody asked about.
  assert.deepEqual(unread([run(1, 'failure'), run(2, 'failure')], [jobs(1, { T: 'failure' })]), [
    { run: 2, attempt: 1 },
  ]);
});

test('ci with no readable attempt is not checked, also when no run failed in the end', () => {
  assert.equal(parse([run(1, 'success', { attempt: 2 })], [jobs(1, null, 1), jobs(1, null, 2)]).status, 'not-checked');
  assert.equal(parse([run(1, 'success')], []).status, 'ok');
});

test('ci publishes only plain job names, and nothing of a title', () => {
  const title = { workflowName: 'CI (scoped)', displayTitle: 'private title' };
  const result = parse(
    [run(1, 'failure', title), run(2, 'success', title)],
    [
      jobs(1, { 'Run acceptance tests': 'failure', 'private: $(x)': 'failure', ['private '.repeat(20)]: 'failure' }),
      jobs(2, { 'Run acceptance tests': 'success', 'private `y`': 'success' }),
    ],
  );
  assert.deepEqual(result.figures.failedJobs, { other: 1, 'Run acceptance tests': 1 });
  assert.deepEqual(
    result.items.map((item) => item.place),
    ['Run acceptance tests'],
  );
  assert.doesNotMatch(JSON.stringify(result), /private/);
});

test('ci that cannot be read is not checked', () => {
  for (const text of [undefined, '', '{"runs": [', '{}', JSON.stringify({ runs: [{}], jobs: [] })]) {
    assert.equal(parseCi(text, '2026-01-01').status, 'not-checked');
  }
  assert.deepEqual(parseCi({ reason: 'gh stopped' }, '2026-01-01'), { status: 'not-checked', reason: 'gh stopped' });
  assert.equal(parse([run(1, 'failure')], [jobs(1, null)]).status, 'not-checked');
});
