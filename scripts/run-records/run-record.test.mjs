import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./run-record.mjs', import.meta.url));
const PLAN = 'docs/superpowers/plans/2026-01-02-a-feature.md';
const RECORD = 'docs/superpowers/runs/2026-01-02-a-feature.md';

async function write(dir, path, text) {
  await mkdir(dirname(join(dir, path)), { recursive: true });
  await writeFile(join(dir, path), text);
}

/** A repository with a plan, its spec, a ledger and one transcript of the branch wip/1-a. */
async function repository(t) {
  const dir = await mkdtemp(join(tmpdir(), 'run-record-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await write(dir, PLAN, '**Spec:** [the design](../specs/2026-01-02-a-feature-design.md)\n');
  await write(dir, 'docs/superpowers/specs/2026-01-02-a-feature-design.md', '# Design\n');
  await write(dir, '.superpowers/sdd/2026-01-02-a-feature/progress.md', 'Task 1: done\n');
  const row = { gitBranch: 'wip/1-a', timestamp: '2026-01-02T10:00:00.000Z', type: 'user', message: { content: 'secret words' } };
  await write(dir, 'transcripts/-p-cablan/s.jsonl', `${JSON.stringify(row)}\n`);
  return dir;
}

const CI = `${JSON.stringify([{ databaseId: 7, workflowName: 'CI', conclusion: 'success', status: 'completed' }])}\n`;

function command(dir, { args = ['--plan', PLAN, '--branch', 'wip/1-a'], transcripts = 'transcripts', input = CI } = {}) {
  const all = [SCRIPT, ...args, '--transcripts', transcripts, '--project-prefix', '-p-cablan'];
  return spawnSync(process.execPath, all, { cwd: dir, input, encoding: 'utf8' });
}

const read = (dir) => readFile(join(dir, RECORD), 'utf8');

test('creates a record', async (t) => {
  const dir = await repository(t);
  const { status, stdout } = command(dir);
  assert.equal(status, 0);
  assert.equal(stdout, `${RECORD}\n`);
  const text = await read(dir);
  assert.match(text, /\nfeature: a-feature\nspec: docs\/superpowers\/specs\/2026-01-02-a-feature-design.md\n/);
  assert.match(text, new RegExp(`\nplan: ${PLAN}\n`));
  assert.match(text, /\nstarted: 2026-01-02T10:00:00.000Z\n/);
  assert.match(text, /\n {2}main: \{"dispatches":1,/);
  assert.match(text, /"run":7,"workflow":"CI","result":"success"/);
  assert.match(text, /\n## Ledger\n<!-- ledger -->\n\nTask 1: done\n$/);
  assert.doesNotMatch(text, /secret words/);
});

test('a second run keeps edits', async (t) => {
  const dir = await repository(t);
  command(dir);
  const edited = (await read(dir)).replace('outcome: unknown', 'outcome: landed').replace(/_To write: where.*_/, 'None');
  await write(dir, RECORD, edited);
  await rm(join(dir, '.superpowers'), { recursive: true });
  assert.equal(command(dir).status, 0);
  assert.equal(await read(dir), edited);
});

for (const [name, args] of [
  ['without a plan', ['--branch', 'wip/1-a']],
  ['without a branch', ['--plan', PLAN]],
  ['for a plan that does not exist', ['--plan', 'docs/superpowers/plans/none.md', '--branch', 'wip/1-a']],
  ['for a file outside the plans', ['--plan', 'docs/superpowers/specs/2026-01-02-a-feature-design.md', '--branch', 'wip/1-a']],
  ['for an unknown argument', ['--plan', PLAN, '--branch', 'wip/1-a', '--nope']],
]) {
  test(`fails with 2 ${name}`, async (t) => {
    const { status, stderr } = command(await repository(t), { args });
    assert.equal(status, 2);
    assert.match(stderr, /usage:/);
  });
}

test('succeeds with unknown figures when transcripts and GitHub are both unavailable', async (t) => {
  const dir = await repository(t);
  const { status, stderr } = command(dir, { transcripts: 'nowhere', input: 'unavailable\n' });
  assert.equal(status, 0);
  assert.match(stderr, /transcripts/);
  assert.match(stderr, /CI runs unknown/);
  assert.match(await read(dir), /\nstarted: unknown\nended: unknown\nagents: unknown\nci: unknown\n/);
});

test('never overwrites a record it cannot parse', async (t) => {
  const dir = await repository(t);
  await write(dir, RECORD, 'written by hand\n');
  const { status, stderr } = command(dir);
  assert.equal(status, 0);
  assert.match(stderr, /left as it is/);
  assert.equal(await read(dir), 'written by hand\n');
});
