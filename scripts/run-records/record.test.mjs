import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSpec, parseRecord, refreshRecord, renderRecord } from './record.mjs';

const usage = (extra = {}) => ({
  dispatches: 1,
  models: ['claude-test-1'],
  active_minutes: 40,
  input_tokens: 1,
  output_tokens: 2,
  cache_read_tokens: 3,
  cache_write_tokens: 4,
  ...extra,
});

const run = (extra = {}) => ({ run: 7, workflow: 'CI', result: 'failure', minutes: 18, ...extra });

const figures = (extra = {}) => ({
  feature: 'a-feature',
  spec: 'docs/superpowers/specs/2026-01-01-a-feature-design.md',
  plan: 'docs/superpowers/plans/2026-01-01-a-feature.md',
  branches: ['wip/1-a'],
  started: '2026-01-01T10:00:00.000Z',
  ended: '2026-01-01T11:00:00.000Z',
  agents: { main: usage(), 'plugin:reviewer': usage({ input_tokens: 'unknown' }) },
  ci: [run()],
  ledger: '# Progress\n\nTask 1: done\n',
  ...extra,
});

const created = (extra) => refreshRecord(null, figures(extra)).record;
const refresh = (previous, extra) => refreshRecord(parseRecord(renderRecord(previous)), figures(extra));

test('renders and parses back the same record', () => {
  for (const record of [created(), created({ agents: {}, ci: [] }), created({ agents: 'unknown', ci: 'unknown' })]) {
    assert.deepEqual(parseRecord(renderRecord(record)), record);
  }
});

test('writes the header as plain words or JSON', () => {
  const text = renderRecord(created());
  assert.match(text, /^---\nschema: 1\nfeature: a-feature\n/);
  assert.match(text, /\nissues: \[\]\nbranches: \["wip\/1-a"\]\noutcome: unknown\nstarted: 2026-01-01T10:00:00.000Z\n/);
  assert.match(text, /\nagents:\n {2}main: \{"dispatches":1,/);
  assert.match(text, /\nci:\n {2}- \{"run":7,"workflow":"CI","result":"failure","minutes":18\}\nfix_rounds: unknown\n---\n/);
  assert.match(renderRecord(created({ ci: [] })), /\nci: \[\]\n/);
});

test('reads values typed by hand', () => {
  const text = renderRecord(created())
    .replace('outcome: unknown', 'outcome: landed')
    .replace('issues: []', 'issues: [190, 191]')
    .replace('fix_rounds: unknown', 'fix_rounds: 2');
  const { header } = parseRecord(text);
  assert.equal(header.outcome, 'landed');
  assert.deepEqual(header.issues, [190, 191]);
  assert.equal(header.fix_rounds, 2);
});

test('refuses text without a header or without a section it would have to write back', () => {
  assert.throws(() => parseRecord('# Run: a-feature\n'), /header/);
  assert.throws(() => parseRecord(renderRecord(created()).replace('## Lessons', '## Learned')), /Lessons/);
  assert.throws(() => parseRecord(renderRecord(created()).replace('<!-- ledger -->\n', '')), /ledger/);
  assert.throws(() => parseRecord(renderRecord(created()).replace('## Ledger\n', '')), /ledger/);
  assert.match(renderRecord(created()), /\n## Ledger\n<!-- ledger -->\n\n# Progress\n/);
  assert.throws(() => parseRecord(renderRecord(created()).replace('schema: 1', 'not a field')), /header/);
});

test('a refresh keeps the written parts', () => {
  const previous = created();
  previous.lessons = 'The spec missed a case.\n\n### Suggested\n\nAdd it.';
  previous.notes = '"Departed from the plan."';
  Object.assign(previous.header, { issues: [190], outcome: 'landed', fix_rounds: 2 });
  const { record } = refresh(previous, { ended: '2026-01-02T00:00:00.000Z', ci: [run(), run({ run: 8 })] });
  assert.equal(record.lessons, previous.lessons);
  assert.equal(record.notes, previous.notes);
  assert.deepEqual(record.header.issues, [190]);
  assert.equal(record.header.outcome, 'landed');
  assert.equal(record.header.fix_rounds, 2);
  assert.equal(record.header.ended, '2026-01-02T00:00:00.000Z');
  assert.deepEqual(record.header.ci, [run(), run({ run: 8 })]);
});

test('a refresh keeps what was written under the title', () => {
  const intro = 'Read this first.\n\n> and this';
  const text = renderRecord(created()).replace('# Run: a-feature\n', `# Run: a-feature\n\n${intro}\n`);
  assert.equal(parseRecord(text).intro, intro);
  const once = refreshRecord(parseRecord(text), figures()).record;
  const twice = refresh(once).record;
  assert.equal(twice.intro, intro);
  assert.match(renderRecord(twice), /\n# Run: a-feature\n\nRead this first\.\n\n> and this\n\n## Lessons\n/);
});

test('unknown never replaces a known figure', () => {
  const previous = created();
  const { record, warnings } = refresh(previous, { started: 'unknown', ended: 'unknown', agents: 'unknown', ci: 'unknown' });
  assert.deepEqual(record.header, previous.header);
  assert.match(warnings.join('\n'), /started[\s\S]*ended[\s\S]*agents[\s\S]*ci/);
});

test('unknown never replaces a known figure of one agent type or CI run', () => {
  const agents = {
    main: usage({ input_tokens: 'unknown', output_tokens: 20 }),
    'plugin:reviewer': usage({ input_tokens: 'unknown' }),
  };
  const { record, warnings } = refresh(created(), { agents, ci: [run({ minutes: 'unknown' })] });
  assert.deepEqual(record.header.agents.main, usage({ output_tokens: 20 }));
  assert.equal(record.header.agents['plugin:reviewer'].input_tokens, 'unknown');
  assert.deepEqual(record.header.ci, [run()]);
  assert.match(warnings.join('\n'), /input_tokens of main/);
  assert.doesNotMatch(warnings.join('\n'), /reviewer/);
});

const saved = () =>
  created({
    branches: ['wip/1-a', 'wip/1-b'],
    agents: { main: usage({ dispatches: 2, output_tokens: 20 }), 'qa-engineer': usage() },
    ci: [run({ run: 7 }), run({ run: 8 })],
  });
// The same branches, named in another order.
const sameBranches = (extra) => ({ branches: ['wip/1-b', 'wip/1-a'], ...extra });

test('a refresh keeps a saved agent type that the new figures lack', () => {
  const { record, warnings } = refresh(saved(), sameBranches({ agents: { main: usage({ dispatches: 2, output_tokens: 30 }) } }));
  assert.deepEqual(record.header.agents.main, usage({ dispatches: 2, output_tokens: 30 }));
  assert.deepEqual(record.header.agents['qa-engineer'], usage());
  assert.match(warnings.join('\n'), /qa-engineer/);
});

for (const [what, shrunk] of [
  ['dispatches', { dispatches: 1, output_tokens: 90 }],
  ['output tokens', { dispatches: 3, output_tokens: 19 }],
]) {
  test(`a refresh keeps the whole saved entry of an agent type with fewer ${what}`, () => {
    const agents = { main: usage({ ...shrunk, input_tokens: 500 }), 'qa-engineer': usage() };
    const { record, warnings } = refresh(saved(), sameBranches({ agents }));
    assert.deepEqual(record.header.agents.main, usage({ dispatches: 2, output_tokens: 20 }));
    assert.match(warnings.join('\n'), /main/);
    assert.doesNotMatch(warnings.join('\n'), /qa-engineer/);
  });
}

test('a refresh keeps the saved CI runs that are no longer listed, oldest first', () => {
  const { record, warnings } = refresh(saved(), sameBranches({ ci: [run({ run: 9 })] }));
  assert.deepEqual(record.header.ci, [run({ run: 7 }), run({ run: 8 }), run({ run: 9 })]);
  assert.match(warnings.join('\n'), /2 saved CI runs/);
});

test('a refresh keeps the earlier start and the later end', () => {
  const shorter = sameBranches({ started: '2026-01-01T10:30:00.000Z', ended: '2026-01-01T10:45:00.000Z' });
  const kept = refresh(saved(), shorter).record.header;
  assert.equal(kept.started, '2026-01-01T10:00:00.000Z');
  assert.equal(kept.ended, '2026-01-01T11:00:00.000Z');
  const longer = sameBranches({ started: '2026-01-01T09:00:00.000Z', ended: '2026-01-01T12:00:00.000Z' });
  const widened = refresh(saved(), longer).record.header;
  assert.equal(widened.started, '2026-01-01T09:00:00.000Z');
  assert.equal(widened.ended, '2026-01-01T12:00:00.000Z');
});

test('new figures win when the branches were changed', () => {
  const changed = {
    branches: ['wip/1-a'],
    started: '2026-01-01T10:30:00.000Z',
    ended: '2026-01-01T10:45:00.000Z',
    agents: { main: usage({ output_tokens: 1 }) },
    ci: [run({ run: 9 })],
  };
  const { record, warnings } = refresh(saved(), changed);
  for (const [key, value] of Object.entries(changed)) assert.deepEqual(record.header[key], value);
  assert.deepEqual(warnings, []);
  const gone = refresh(saved(), { branches: ['wip/1-a'], started: 'unknown', agents: 'unknown', ci: 'unknown' });
  assert.equal(gone.record.header.started, '2026-01-01T10:00:00.000Z');
  assert.deepEqual(gone.record.header.agents, saved().header.agents);
  assert.deepEqual(gone.record.header.ci, saved().header.ci);
});

test('keeps the saved ledger when the workspace is gone', () => {
  const { record, warnings } = refresh(created(), { ledger: null });
  assert.equal(record.ledger, '# Progress\n\nTask 1: done\n');
  assert.deepEqual(warnings, []);
});

test('takes the workspace ledger while there is one', () => {
  assert.equal(refresh(created(), { ledger: 'newer\n' }).record.ledger, 'newer\n');
});

test('keeps a ledger with [removed] in it', () => {
  const previous = created();
  previous.ledger = 'password [removed]\n';
  const { record, warnings } = refresh(previous, { ledger: 'password hunter2\n' });
  assert.equal(record.ledger, 'password [removed]\n');
  assert.match(warnings.join('\n'), /\[removed\]/);
});

test('says when there is no ledger at all', () => {
  const first = refreshRecord(null, figures({ ledger: null }));
  assert.equal(first.record.ledger, '_No ledger was found._\n');
  assert.match(first.warnings.join('\n'), /ledger/);
  assert.match(refresh(first.record, { ledger: null }).warnings.join('\n'), /ledger/);
});

test('a ledger heading quoted in the notes stays in the notes', () => {
  const previous = created();
  previous.notes = 'The report said:\n\n## Ledger\n\nand went on.';
  const once = refresh(previous, { ledger: null }).record;
  const twice = refresh(once, { ledger: null }).record;
  assert.equal(twice.notes, previous.notes);
  assert.equal(twice.ledger, previous.ledger);
});

test('keeps a ledger that has the marker line in it', () => {
  const ledger = 'one\n<!-- ledger -->\n## Ledger\n<!-- ledger -->\ntwo\n';
  const twice = refresh(refresh(created({ ledger }), { ledger: null }).record, { ledger: null }).record;
  assert.equal(twice.ledger, ledger);
  assert.equal(twice.notes, created().notes);
});

test('keeps a ledger verbatim', () => {
  const ledger = '\n## Ledger\n---\n# heading\n## Lessons\n\n  indented  \n\nno newline at the end';
  const twice = refresh(refresh(created({ ledger }), { ledger: null }).record, { ledger: null }).record;
  assert.equal(twice.ledger, ledger);
});

const plan = '2026-01-02-a-feature';
const sameName = `${plan}-design.md`;

test('findSpec takes the link on the Spec line', () => {
  const text = 'See [an older one](../specs/old.md).\n\n**Spec:** [the design](../specs/linked.md)\n';
  assert.equal(findSpec(text, plan, ['old.md', 'linked.md', sameName]), 'linked.md');
});

test('findSpec takes the spec with the same name when the linked file is missing', () => {
  assert.equal(findSpec('**Spec:** [d](../specs/gone.md)\n[o](../specs/old.md)\n', plan, ['old.md', sameName]), sameName);
});

test('findSpec takes a link elsewhere only', () => {
  const text = 'Builds on [a](../specs/gone.md) and `docs/superpowers/specs/old.md`.\n';
  assert.equal(findSpec(text, plan, ['old.md']), 'old.md');
});

test('findSpec says none when there is nothing', () => {
  assert.equal(findSpec('# Plan\n', plan, ['old.md']), 'none');
});
