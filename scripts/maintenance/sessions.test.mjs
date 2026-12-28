import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { commandName, readSessions } from './sessions.mjs';

const PREFIX = '-p-cablan';
const at = (minute) => new Date(Date.UTC(2026, 0, 10, 10, minute)).toISOString();
const usage = (output) => ({
  input_tokens: 1,
  output_tokens: output,
  cache_read_input_tokens: 2,
  cache_creation_input_tokens: 3,
});
const said = (minute, id, output, content = []) => ({
  type: 'assistant',
  timestamp: at(minute),
  message: { id, model: 'claude-test-1', content, usage: usage(output) },
});
const ran = (minute, id, command) =>
  said(minute, `m-${id}`, 1, [{ type: 'tool_use', id, name: 'Bash', input: { command } }]);
const failed = (minute, id, content = 'Exit code 1\nprivate output') => ({
  type: 'user',
  timestamp: at(minute),
  message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: true, content }] },
});
const typed = (minute, content = 'private words') => ({ type: 'user', timestamp: at(minute), message: { content } });

/** Reads `{ path: rows }`; a string is written as it is. */
async function read(t, files, since = '2026-01-10') {
  const transcriptsDir = await mkdtemp(join(tmpdir(), 'maintenance-'));
  t.after(() => rm(transcriptsDir, { recursive: true, force: true }));
  for (const [path, rows] of Object.entries(files)) {
    await mkdir(dirname(join(transcriptsDir, path)), { recursive: true });
    const text = typeof rows === 'string' ? rows : rows.map((row) => `${JSON.stringify(row)}\n`).join('');
    await writeFile(join(transcriptsDir, path), text);
  }
  return readSessions({ transcriptsDir, projectPrefix: PREFIX, since });
}

test('sessions count a repeated message once, also across files', async (t) => {
  const { status, items, figures } = await read(t, {
    [`${PREFIX}/s.jsonl`]: [said(0, 'm1', 5), said(0, 'm1', 100), said(1, 'm1', 50)],
    [`${PREFIX}/s/subagents/agent-a.jsonl`]: [said(1, 'm1', 100), said(1, 'm2', 7)],
  });
  assert.equal(status, 'ok');
  assert.deepEqual(items, []);
  assert.equal(figures.sessions.length, 1);
  assert.equal(figures.sessions[0].outputTokens, 107);
  assert.equal(figures.sessions[0].inputTokens, 2);
  assert.equal(figures.sessions[0].subagents, 1);
});

test('sessions of every worktree count, whatever the branch, and those of a sibling project do not', async (t) => {
  const { figures } = await read(t, {
    [`${PREFIX}/s.jsonl`]: [{ ...said(0, 'm1', 1), gitBranch: 'main' }],
    [`${PREFIX}--claude-worktrees-director-7-ab/t.jsonl`]: [{ ...said(0, 'm2', 1), gitBranch: 'wip/7' }],
    [`${PREFIX}-director/u.jsonl`]: [said(0, 'm3', 1)],
  });
  assert.deepEqual(figures.sessions.map((session) => session.id).sort(), ['s', 't']);
  assert.equal(figures.totals.sessions, 2);
});

test("sessions' time is one timeline of the session and its sub-agents, with the longest waits apart", async (t) => {
  const { figures } = await read(t, {
    [`${PREFIX}/s.jsonl`]: [typed(0), typed(20), typed(50)],
    [`${PREFIX}/s/subagents/agent-a.jsonl`]: [typed(1), typed(8), typed(14)],
  });
  assert.equal(figures.sessions[0].activeMinutes, 20);
  assert.deepEqual(figures.sessions[0].longestWaits, [30]);
});

test('sessions leave out what came before the period', async (t) => {
  const before = { ...said(0, 'old', 1000), timestamp: '2026-01-01T10:00:00.000Z' };
  const { figures } = await read(t, {
    [`${PREFIX}/s.jsonl`]: [before, said(0, 'm1', 1)],
    [`${PREFIX}/t.jsonl`]: [{ ...before, message: { ...before.message, id: 'old2' } }],
  });
  assert.deepEqual(
    figures.sessions.map(({ id, outputTokens }) => [id, outputTokens]),
    [['s', 1]],
  );
});

test('sessions name failed commands, with no argument, path or conversation text', async (t) => {
  const result = await read(t, {
    [`${PREFIX}/s.jsonl`]: [
      typed(0),
      ran(1, 'a', 'cd /home/private && make secret-target'),
      failed(2, 'a'),
      failed(2, 'a'),
      ran(3, 'b', 'PASSWORD=private /home/private/tool.sh'),
      failed(4, 'b', [{ type: 'text', text: 'private output' }]),
      ran(5, 'c', 'git push'),
      failed(6, 'c', 'PreToolUse:Bash hook error: private'),
      ran(7, 'd', 'npm test'),
    ],
  });
  assert.deepEqual(result.figures.sessions[0].failedCommands, { make: 1, other: 1 });
  assert.equal(result.figures.sessions[0].refusedCommands, 1);
  assert.deepEqual(result.figures.totals.failedCommands, { make: 1, other: 1 });
  assert.doesNotMatch(JSON.stringify(result), /private|secret|PASSWORD|\//);
});

test('a command is named only when it is a known program, so no value is published', () => {
  const secrets = [
    'TOKEN=abc\\ hunter2 npm test',
    'TOKEN="a\\" hunter2 " npm t',
    'cd a\\ b && hunter2',
    'hunter2',
    'git2 x',
  ];
  for (const text of secrets) assert.doesNotMatch(commandName(text), /hunter|git/, text);
  assert.equal(commandName('git status'), 'git');
  assert.equal(commandName('# say what\ncd "/a b"; docker ps'), 'docker');
  assert.equal(commandName('CI=1 TOKEN="a b" npm test'), 'npm');
  for (const text of [
    '/opt/x/run',
    './run',
    '"quoted name"',
    'KEY=abc',
    '$(cat x)',
    'user@host',
    'a'.repeat(40),
    '',
    undefined,
  ]) {
    assert.equal(commandName(text), 'other');
  }
});

test('sessions whose token counts have an unknown shape say so', async (t) => {
  const row = said(0, 'm1', 1);
  row.message.usage = { tokens: 5 };
  const { figures } = await read(t, { [`${PREFIX}/s.jsonl`]: [row] });
  assert.equal(figures.sessions[0].outputTokens, 'unknown');
  assert.equal(figures.totals.unreadableMessages, 1);
});

test('sessions that cannot be read are not checked, without naming a path', async (t) => {
  const missing = await readSessions({
    transcriptsDir: '/nowhere/private',
    projectPrefix: PREFIX,
    since: '2026-01-10',
  });
  assert.equal(missing.status, 'not-checked');
  assert.doesNotMatch(missing.reason, /private/);
  assert.equal((await read(t, { '-p-other/s.jsonl': [typed(0)] })).status, 'not-checked');
  assert.equal((await read(t, { [`${PREFIX}/s.jsonl`]: 'not json\n' })).status, 'not-checked');
  assert.equal((await read(t, { [`${PREFIX}/s.jsonl`]: [typed(0)] }, 'yesterday')).status, 'not-checked');
});
