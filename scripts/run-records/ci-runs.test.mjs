import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCiRuns } from './ci-runs.mjs';

/** A run as `gh run list --json` prints it. */
const run = (id, overrides = {}) => ({
  databaseId: id,
  workflowName: 'CI',
  status: 'completed',
  conclusion: 'success',
  createdAt: `2026-01-0${id}T14:15:00Z`,
  startedAt: `2026-01-0${id}T14:15:16Z`,
  updatedAt: `2026-01-0${id}T14:33:41Z`,
  ...overrides,
});
const lines = (...branches) => branches.map((runs) => `${JSON.stringify(runs)}\n`).join('');

test('lists the CI runs oldest first', () => {
  const { ci, warnings } = parseCiRuns(lines([run(2, { conclusion: 'failure' }), run(1)]));
  assert.deepEqual(ci, [
    { run: 1, workflow: 'CI', result: 'success', minutes: 18 },
    { run: 2, workflow: 'CI', result: 'failure', minutes: 18 },
  ]);
  assert.deepEqual(warnings, []);
});

test('keeps only CI and CI (scoped)', () => {
  const { ci } = parseCiRuns(lines([run(1, { workflowName: 'Deploy staging' }), run(2, { workflowName: 'CI (scoped)' })]));
  assert.deepEqual(ci.map((r) => r.workflow), ['CI (scoped)']);
});

test('joins the runs of several branches', () => {
  const { ci } = parseCiRuns(lines([run(3)], [run(1)]));
  assert.deepEqual(ci.map((r) => r.run), [1, 3]);
});

test('shows the status of a run that has not finished', () => {
  const { ci } = parseCiRuns(lines([run(1, { conclusion: '', status: 'in_progress' })]));
  assert.deepEqual(ci, [{ run: 1, workflow: 'CI', result: 'in_progress', minutes: 'unknown' }]);
});

test('reports unknown when GitHub could not be read', () => {
  const { ci, warnings } = parseCiRuns(`${lines([run(1)])}unavailable\n`);
  assert.equal(ci, 'unknown');
  assert.equal(warnings.length, 1);
});

test('reports unknown for output it does not understand', () => {
  for (const text of ['', '{"message":"Not Found"}\n', '[{"databaseId":\n']) {
    const { ci, warnings } = parseCiRuns(text);
    assert.equal(ci, 'unknown');
    assert.equal(warnings.length, 1);
  }
});

test('no runs is an empty list, not unknown', () => {
  assert.deepEqual(parseCiRuns('[]\n'), { ci: [], warnings: [] });
});

test('warns when a finished run has no readable times', () => {
  const { ci, warnings } = parseCiRuns(
    lines([
      run(1, { startedAt: undefined }),
      run(2, { updatedAt: 'soon' }),
      run(3, { conclusion: '', status: 'in_progress' }),
    ]),
  );
  assert.deepEqual(ci.map((r) => r.minutes), ['unknown', 'unknown', 'unknown']);
  assert.equal(warnings.length, 2);
});
