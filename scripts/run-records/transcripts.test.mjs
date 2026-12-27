import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readFigures } from './transcripts.mjs';

/** A transcript row `at` minutes past 10:00. With an `id` it is an assistant row, else a user row. */
function row({ branch = 'wip/1-a', at = 0, id, output = 10, usage, model = 'claude-test-1', content = 'hello', ...rest }) {
  const base = { gitBranch: branch, timestamp: new Date(Date.UTC(2026, 0, 1, 10, at)).toISOString(), ...rest };
  if (!id) return { ...base, type: 'user', message: { content } };
  const counted = { input_tokens: 1, output_tokens: output, cache_read_input_tokens: 2, cache_creation_input_tokens: 3 };
  return { ...base, type: 'assistant', message: { id, model, content, usage: usage ?? counted } };
}

/** Writes `{ path: rows }` under a temporary transcripts folder; a string is written as it is. */
async function transcripts(t, files) {
  const dir = await mkdtemp(join(tmpdir(), 'run-records-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [path, rows] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    const text = typeof rows === 'string' ? rows : rows.map((r) => `${JSON.stringify(r)}\n`).join('');
    await writeFile(join(dir, path), text);
  }
  return dir;
}

async function figures(t, files, branches = ['wip/1-a']) {
  return readFigures({ transcriptsDir: await transcripts(t, files), projectPrefix: '-p-cablan', branches });
}

test('counts a message stored in several rows once', async (t) => {
  const m1 = row({ id: 'm1', output: 100 });
  const { agents, warnings } = await figures(t, { '-p-cablan/s.jsonl': [m1, m1, m1] });
  assert.deepEqual(agents.main, {
    dispatches: 1,
    models: ['claude-test-1'],
    active_minutes: 0,
    input_tokens: 1,
    output_tokens: 100,
    cache_read_tokens: 2,
    cache_write_tokens: 3,
  });
  assert.deepEqual(warnings, []);
});

test('uses the row with the most output tokens', async (t) => {
  const rows = [row({ id: 'm1', output: 1 }), row({ id: 'm1', output: 100 }), row({ id: 'm1', output: 50 })];
  const { agents } = await figures(t, { '-p-cablan/s.jsonl': rows });
  assert.equal(agents.main.output_tokens, 100);
});

test('counts a message copied into a second file once', async (t) => {
  const { agents } = await figures(t, {
    '-p-cablan/s.jsonl': [row({ id: 'm1', output: 100 })],
    '-p-cablan/t.jsonl': [row({ id: 'm1', output: 100 })],
  });
  assert.equal(agents.main.output_tokens, 100);
  assert.equal(agents.main.dispatches, 2);
});

test('separates two features built in one session', async (t) => {
  const rows = [
    row({ branch: 'wip/2-b', at: 0, id: 'b1', output: 7 }),
    row({ at: 1 }),
    row({ at: 2, id: 'a1', output: 100 }),
    row({ branch: 'wip/2-b', at: 3, id: 'b2', output: 7 }),
  ];
  const { agents, started, ended } = await figures(t, { '-p-cablan/s.jsonl': rows });
  assert.equal(agents.main.output_tokens, 100);
  assert.equal(started, '2026-01-01T10:01:00.000Z');
  assert.equal(ended, '2026-01-01T10:02:00.000Z');
});

test('adds up several branches of one feature', async (t) => {
  const rows = [row({ id: 'm1', output: 100 }), row({ branch: 'wip/1-a-2', at: 1, id: 'm2', output: 5 })];
  const { agents, ended } = await figures(t, { '-p-cablan/s.jsonl': rows }, ['wip/1-a', 'wip/1-a-2']);
  assert.equal(agents.main.output_tokens, 105);
  assert.equal(ended, '2026-01-01T10:01:00.000Z');
});

test('warns about other branches of the same sessions, counting each message once', async (t) => {
  const other = row({ branch: 'director/x', at: 1, id: 'o1', content: 'secret words' });
  const { agents, warnings } = await figures(t, {
    '-p-cablan/s.jsonl': [row({ id: 'm1', output: 100 }), other, other, row({ branch: 'main', id: 'o2' })],
    '-p-cablan/s/subagents/agent-x.jsonl': [row({ branch: 'director/x', id: 'o3' }), other],
    '-p-cablan/t.jsonl': [row({ id: 'm2', output: 1 })],
    '-p-cablan/t/subagents/agent-y.jsonl': [row({ branch: 'director/x', id: 'o4' })],
  });
  assert.equal(agents.main.output_tokens, 101);
  assert.deepEqual(warnings, [
    'not counted: 3 messages on director/x, in the same sessions; add it to BRANCH if this feature was built there',
    'not counted: 1 message on main, in the same sessions; add it to BRANCH if this feature was built there',
  ]);
});

test('counts a sub-agent on the requested branch towards its session', async (t) => {
  const { warnings } = await figures(t, {
    '-p-cablan/s.jsonl': [row({ branch: 'director/x', id: 'o1' })],
    '-p-cablan/s/subagents/agent-x.jsonl': [row({ id: 'x1' })],
  });
  assert.match(warnings.join(), /1 message on director\/x/);
});

test('does not warn about a session wholly on the requested branches, or an unrelated one', async (t) => {
  const { warnings } = await figures(t, {
    '-p-cablan/s.jsonl': [
      row({ id: 'm1' }),
      row({ branch: '', id: 'n1' }),
      row({ branch: 'director/x', at: 1 }),
      row({ branch: 'director/x', id: 's1', model: '<synthetic>' }),
    ],
    '-p-cablan/t.jsonl': [row({ branch: 'director/x', id: 'o1' })],
  });
  assert.deepEqual(warnings, []);
});

test('groups sub-agents by type', async (t) => {
  const meta = JSON.stringify({ agentType: 'backend-engineer' });
  const { agents } = await figures(t, {
    '-p-cablan/s.jsonl': [row({ id: 'm1' })],
    '-p-cablan/s/subagents/agent-x.jsonl': [row({ id: 'x1', output: 100 })],
    '-p-cablan/s/subagents/agent-x.meta.json': meta,
    '-p-cablan/s/subagents/workflows/w/agent-y.jsonl': [row({ id: 'y1', output: 5 })],
    '-p-cablan/s/subagents/workflows/w/agent-y.meta.json': meta,
    '-p-cablan/s/subagents/agent-z.jsonl': [row({ id: 'z1', attributionAgent: 'Explore' })],
    '-p-cablan/s/subagents/agent-other.jsonl': [row({ branch: 'wip/2-b', id: 'o1' })],
    '-p-cablan/s/subagents/agent-other.meta.json': meta,
  });
  assert.deepEqual(Object.keys(agents), ['main', 'backend-engineer', 'Explore']);
  assert.equal(agents['backend-engineer'].dispatches, 2);
  assert.equal(agents['backend-engineer'].output_tokens, 105);
});

test('falls back to attributionAgent, then unknown', async (t) => {
  const { agents } = await figures(t, {
    '-p-cablan/s/subagents/agent-x.jsonl': [row({ id: 'x1', attributionAgent: 'qa-engineer' })],
    '-p-cablan/s/subagents/agent-y.jsonl': [row({ id: 'y1' })],
  });
  assert.deepEqual(Object.keys(agents), ['qa-engineer', 'unknown']);
});

test('leaves waits over 10 minutes out of the active time', async (t) => {
  const { agents } = await figures(t, { '-p-cablan/s.jsonl': [row({ at: 0 }), row({ at: 5 }), row({ at: 45 })] });
  assert.equal(agents.main.active_minutes, 5);
});

test('models are unique, sorted and without <synthetic>', async (t) => {
  const rows = ['claude-b', '<synthetic>', 'claude-a', 'claude-b'].map((model, i) => row({ id: `m${i}`, model }));
  const { agents } = await figures(t, { '-p-cablan/s.jsonl': rows });
  assert.deepEqual(agents.main.models, ['claude-a', 'claude-b']);
});

test('ignores sibling projects', async (t) => {
  const { agents } = await figures(t, {
    '-p-cablan/s.jsonl': [row({ id: 'm1', output: 100 })],
    '-p-cablan-director/s.jsonl': [row({ id: 'd1' })],
    '-p-cablan-meetings--claude-worktrees-x/s.jsonl': [row({ id: 'e1' })],
  });
  assert.equal(agents.main.output_tokens, 100);
});

test('reads worktree folders', async (t) => {
  const { agents } = await figures(t, { '-p-cablan--claude-worktrees-x/s.jsonl': [row({ id: 'm1', output: 100 })] });
  assert.equal(agents.main.output_tokens, 100);
});

test('skips a line that is cut off', async (t) => {
  const text = `${JSON.stringify(row({ id: 'm1', output: 100 }))}\nnull\n{"type":"assi`;
  const { agents } = await figures(t, { '-p-cablan/s.jsonl': text });
  assert.equal(agents.main.output_tokens, 100);
});

test('reports unknown when the folder is missing', async (t) => {
  const result = await figures(t, { '-p-other/s.jsonl': [row({ id: 'm1' })] });
  assert.equal(result.started, 'unknown');
  assert.equal(result.ended, 'unknown');
  assert.equal(result.agents, 'unknown');
  assert.equal(result.warnings.length, 1);
});

test('reports unknown when the transcripts folder cannot be read', async () => {
  const result = await readFigures({ transcriptsDir: '/nonexistent', projectPrefix: '-p-cablan', branches: ['wip/1-a'] });
  assert.equal(result.agents, 'unknown');
  assert.equal(result.warnings.length, 1);
});

test('reports unknown tokens when usage has an unknown shape', async (t) => {
  const rows = [row({ id: 'm1', usage: { tokens: 5 } })];
  const { agents, started, warnings } = await figures(t, { '-p-cablan/s.jsonl': rows });
  assert.equal(agents.main.input_tokens, 'unknown');
  assert.equal(agents.main.output_tokens, 'unknown');
  assert.equal(agents.main.cache_read_tokens, 'unknown');
  assert.equal(agents.main.cache_write_tokens, 'unknown');
  assert.equal(started, '2026-01-01T10:00:00.000Z');
  assert.equal(warnings.length, 1);
});

test('returns no conversation text', async (t) => {
  const rows = [row({ content: 'SECRET-TEXT' }), row({ id: 'm1', content: [{ type: 'text', text: 'SECRET-TEXT' }] })];
  const result = await figures(t, { '-p-cablan/s.jsonl': `${rows.map((r) => JSON.stringify(r)).join('\n')}\n{"SECRET-TEXT` });
  assert.equal(JSON.stringify(result).includes('SECRET-TEXT'), false);
});

test('reports unknown tokens for the one agent type it cannot read', async (t) => {
  const { agents, warnings } = await figures(t, {
    '-p-cablan/s.jsonl': [row({ id: 'm1', output: 100 })],
    '-p-cablan/s/subagents/agent-x.jsonl': [row({ id: 'x1', usage: { tokens: 5 }, attributionAgent: 'qa-engineer' })],
  });
  assert.equal(agents.main.output_tokens, 100);
  assert.equal(agents['qa-engineer'].input_tokens, 'unknown');
  assert.equal(agents['qa-engineer'].output_tokens, 'unknown');
  assert.equal(agents['qa-engineer'].cache_read_tokens, 'unknown');
  assert.equal(agents['qa-engineer'].cache_write_tokens, 'unknown');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /qa-engineer/);
});

test('a <synthetic> row does not make unreadable token counts readable', async (t) => {
  const rows = [row({ id: 's1', model: '<synthetic>' }), row({ at: 5, id: 'm1', usage: { tokens: 5 } })];
  const { agents, warnings } = await figures(t, { '-p-cablan/s.jsonl': rows });
  assert.equal(agents.main.output_tokens, 'unknown');
  assert.equal(agents.main.active_minutes, 5);
  assert.equal(warnings.length, 1);
});

test('a <synthetic> row adds no tokens', async (t) => {
  const rows = [row({ id: 's1', model: '<synthetic>', output: 9 }), row({ id: 'm1', output: 100 })];
  const { agents, warnings } = await figures(t, { '-p-cablan/s.jsonl': rows });
  assert.equal(agents.main.output_tokens, 100);
  assert.deepEqual(warnings, []);
});

test('warns how many messages it skipped when only some are unreadable', async (t) => {
  const bad = { tokens: 5 };
  const { agents, warnings } = await figures(t, {
    '-p-cablan/s.jsonl': [
      row({ id: 'm1', output: 100 }),
      row({ id: 'm2', usage: bad }),
      row({ id: 'm2', usage: bad }),
      row({ id: 'm3', usage: bad }),
      row({ id: 'm4', usage: bad }),
    ],
    // m4 is readable here, so it is not skipped.
    '-p-cablan/t.jsonl': [row({ id: 'm4', output: 5 })],
  });
  assert.equal(agents.main.output_tokens, 105);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /\b2 messages of main\b/);
});
