import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readRepo } from './repo.mjs';

const lines = (count) => 'x\n'.repeat(count);
const ids = (result) => result.items.map((item) => item.id);

/** Reads a repository of `{ path: text }`. */
function read(t, contents, { changed = '', ...rest } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'maintenance-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, text] of Object.entries(contents)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return readRepo({ root, files: Object.keys(contents).join('\n'), changed, previous: null, ...rest });
}

// --- file-size -------------------------------------------------------------------------------

test('files over 800 lines are items, with their growth, and generated ones are not', (t) => {
  const contents = {
    'backend/src/big.ts': lines(850),
    'backend/src/ok.ts': lines(800),
    'frontend/src/app/api/client.ts': lines(5000),
    'frontend/dist/main.js': lines(5000),
    'backend/docs/big.md': lines(5000),
  };
  const first = read(t, contents)['file-size'];
  assert.deepEqual(
    first.items.map((item) => [item.place, item.title]),
    [['backend/src/big.ts', '850 lines']],
  );
  const next = read(
    t,
    { ...contents, 'backend/src/big.ts': lines(900) },
    { previous: { checks: { 'file-size': first } } },
  )['file-size'];
  assert.equal(next.items[0].title, '900 lines, 50 more than last time');
  assert.deepEqual(ids(next), ids(first));
});

// --- switched-off ----------------------------------------------------------------------------

const workflow = `on: push
jobs:
  lint:
    if: \${{ !inputs.quick }}
  # slow:
  #   if: false
  accessibility:
    name: Check accessibility
    if: false
  docs:
    steps:
      - name: Publish
        if: \${{ false }}
`;

test('disabled jobs, skipped tests and lint suppressions are items', (t) => {
  const result = read(t, {
    '.github/workflows/ci.yml': workflow,
    'backend/src/a.spec.ts': "it('runs', f);\n  it.skip('waits', f);\nxdescribe('x', f);\ntest.todo('later');\n",
    'backend/src/b.ts':
      "const text = '// eslint-disable-line x';\n// eslint-disable-next-line no-a, no-b -- why\n// @ts-expect-error\nconst more = 'a; // eslint-disable-line z';\n",
    'frontend/src/c.scss': 'a { b: c; /* stylelint-disable-line no-c */\n d: e; /* stylelint-disable-line no-c */ }\n',
    'acceptance-tests/specs/d.feature': '@planned @task-x\nFeature: d\n  @wip\n  Scenario: e\n',
  })['switched-off'];
  assert.deepEqual(
    result.items.map((item) => `${item.place}: ${item.title}`),
    [
      '.github/workflows/ci.yml: job switched off: accessibility, line 9',
      '.github/workflows/ci.yml: step switched off in job docs, line 13',
      'acceptance-tests/specs/d.feature: scenarios left out with @wip, line 3',
      'backend/src/a.spec.ts: skipped test, line 2',
      'backend/src/a.spec.ts: skipped test, line 3',
      'backend/src/a.spec.ts: skipped test, line 4',
      'backend/src/b.ts: eslint-disable-next-line no-a, no-b, line 2',
      'backend/src/b.ts: @ts-expect-error, line 3',
      'frontend/src/c.scss: stylelint-disable-line no-c, line 1',
      'frontend/src/c.scss: stylelint-disable-line no-c, line 2',
    ],
  );
  assert.equal(new Set(ids(result)).size, 10);
  assert.deepEqual(result.figures, { jobs: 2, tests: 4, suppressions: 4, plannedTags: 1 });
});

test('what is switched off keeps its ID when the code moves', (t) => {
  const text = "// eslint-disable-next-line no-a\nit.skip('waits', f);\n";
  const one = read(t, { 'backend/a.spec.ts': text })['switched-off'];
  const moved = read(t, { 'backend/a.spec.ts': `${lines(5)}${text}` })['switched-off'];
  assert.equal(one.items.length, 2);
  assert.deepEqual(ids(moved), ids(one));
});

// --- claude-md -------------------------------------------------------------------------------

test('CLAUDE.md files near or over the limit of their depth are items', (t) => {
  const { items, figures } = read(t, {
    'CLAUDE.md': 'x'.repeat(20_000),
    'backend/CLAUDE.md': 'x'.repeat(20_000),
    'backend/src/a/CLAUDE.md': 'x'.repeat(15_361),
  })['claude-md'];
  assert.deepEqual(
    items.map((item) => `${item.place}: ${item.title}`),
    [
      'CLAUDE.md: 20000 bytes, 98% of its limit of 20480',
      'backend/src/a/CLAUDE.md: 15361 bytes, over its limit of 15360',
    ],
  );
  assert.equal(figures.sizes['backend/CLAUDE.md'], 20_000);
});

test('paths that a CLAUDE.md names and nothing has are candidates', (t) => {
  const text = [
    '`src/a/gone.ts` and `src/a/here.ts`, `a/here.ts`, `src/a/`, `docs/x.md`, `gone/deep/`',
    '`@scope/package`, `make backend/sh`, `/api/orders`, `src/*.ts`, `src/<name>.ts`, `orders/items`, `.tmp/x.json`, `backend/.env`, `src/app/api/`',
    '```\n`src/in-code.ts`\n```',
  ].join('\n');
  const { items } = read(t, { 'backend/CLAUDE.md': text, 'backend/src/a/here.ts': '', 'docs/x.md': '' })['claude-md'];
  assert.deepEqual(
    items.map((item) => item.title),
    ['maybe a missing path: src/a/gone.ts', 'maybe a missing path: gone/deep/'],
  );
});

// --- docs-due --------------------------------------------------------------------------------

const adr = (status) => `# A decision\n\n- **Status:** ${status}\n`;
const docs = Object.fromEntries([
  ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((name) => [`backend/src/${name}/CLAUDE.md`, name]),
  ...[1, 2, 3, 4, 5, 6, 7].map((number) => [`docs/adrs/000${number}-x.md`, adr('Accepted')]),
  ['docs/adrs/0008-x.md', adr('Superseded by [0009](0009-x.md)')],
  ['docs/adrs/README.md', 'index'],
  ['backend/src/a/deep/x.ts', ''],
  ['backend/src/a/x.spec.ts', ''],
]);

test('docs due are those of the changed folders, five others and three ADRs, never a superseded one', (t) => {
  const { status, items, figures } = read(t, docs, {
    changed: '1\t0\tbackend/src/a/deep/x.ts\n\n2\t2\tbackend/src/a/x.spec.ts\n0\t9\tbackend/src/b/deleted.ts\n',
    previous: { checks: {} },
  })['docs-due'];
  assert.equal(status, 'ok');
  assert.deepEqual(items, []);
  assert.deepEqual(figures.changedFolders, ['backend/src/a/CLAUDE.md', 'backend/src/b/CLAUDE.md']);
  assert.deepEqual(
    figures.others,
    ['c', 'd', 'e', 'f', 'g'].map((name) => `backend/src/${name}/CLAUDE.md`),
  );
  assert.deepEqual(
    figures.adrs,
    [1, 2, 3].map((number) => `docs/adrs/000${number}-x.md`),
  );
  assert.deepEqual(figures.changedSources, ['backend/src/a/deep/x.ts']);
});

test('docs due rotate: those checked longest ago come first', (t) => {
  const seen = [];
  let docsChecked = {};
  for (const round of ['2026-01-02', '2026-01-09', '2026-01-16']) {
    const { figures } = read(t, docs, { previous: { checks: {}, docsChecked } })['docs-due'];
    const due = [...figures.changedFolders, ...figures.others, ...figures.adrs];
    docsChecked = { ...docsChecked, ...Object.fromEntries(due.map((path) => [path, round])) };
    seen.push(figures);
  }
  assert.deepEqual(
    seen[1].others.slice(0, 3),
    ['f', 'g', 'h'].map((name) => `backend/src/${name}/CLAUDE.md`),
  );
  assert.deepEqual(seen[2].adrs[0], 'docs/adrs/0007-x.md');
  assert.equal(new Set(seen.flatMap((figures) => figures.others)).size, 8);
  assert.ok(!seen.some((figures) => figures.adrs.includes('docs/adrs/0008-x.md')));
});

test('a document whose round was emptied, as no reader read it, comes before those checked', (t) => {
  const paths = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((name) => `backend/src/${name}/CLAUDE.md`);
  const docsChecked = Object.fromEntries(['CLAUDE.md', ...paths].map((path) => [path, '2026-01-02']));
  docsChecked['backend/src/h/CLAUDE.md'] = '';
  const { figures } = read(t, docs, { previous: { checks: {}, docsChecked } })['docs-due'];
  assert.equal(figures.others[0], 'backend/src/h/CLAUDE.md');
});

test('the first round takes the documents in turn, whatever changed', (t) => {
  const { figures } = read(t, docs, { changed: '1\t0\tbackend/src/h/x.ts\n' })['docs-due'];
  assert.deepEqual(figures.changedFolders, []);
  assert.deepEqual(
    figures.others,
    ['a', 'b', 'c', 'd', 'e'].map((name) => `backend/src/${name}/CLAUDE.md`),
  );
  assert.equal(figures.adrs.length, 3);
});

test('at most 200 changed sources are listed, those that changed most first, with their full number', (t) => {
  const names = Array.from({ length: 205 }, (_, index) => `backend/src/f${String(index).padStart(3, '0')}.ts`);
  const changed = [...names.map((name) => `1\t1\t${name}`), `3\t0\t${names[204]}`, `-\t-\t${names[0]}`].join('\n');
  const { figures } = read(t, Object.fromEntries(names.map((name) => [name, ''])), { changed })['docs-due'];
  assert.deepEqual(figures.changedSources, [names[204], ...names.slice(0, 199)]);
  assert.equal(figures.changedSourcesTotal, 205);
});

test('a changed file belongs to the nearest CLAUDE.md, not to every one above it', (t) => {
  const contents = {
    'CLAUDE.md': '',
    'backend/CLAUDE.md': '',
    'backend/src/a/CLAUDE.md': '',
    'backend/src/a/x.ts': '',
  };
  const { figures } = read(t, contents, { changed: '1\t1\tbackend/src/a/x.ts', previous: { checks: {} } })['docs-due'];
  assert.deepEqual(figures.changedFolders, ['backend/src/a/CLAUDE.md']);
});

// --- not checked -----------------------------------------------------------------------------

test('without the changed files only the docs due are not checked', (t) => {
  const result = read(t, docs, { changed: { reason: 'git stopped' } });
  assert.deepEqual(result['docs-due'], { status: 'not-checked', reason: 'git stopped' });
  assert.equal(result['claude-md'].status, 'ok');
  assert.equal(result['file-size'].status, 'ok');
});

test('without the list of files nothing is checked', (t) => {
  for (const files of ['', undefined, { reason: 'git stopped' }]) {
    const results = Object.values(read(t, docs, { files }));
    assert.equal(results.length, 4);
    assert.ok(results.every((result) => result.status === 'not-checked'));
  }
});
