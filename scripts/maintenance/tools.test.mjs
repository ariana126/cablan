import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareRounds } from './facts.mjs';
import { parseAudit, parseJscpd, parseKnip, parseSemgrep } from './tools.mjs';

const ids = (result) => result.items.map((item) => item.id);
const titles = (result) => result.items.map((item) => item.title);

// --- npm audit -------------------------------------------------------------------------------

const advisory = (id, severity, title = `problem ${id}`) => ({
  title,
  severity,
  url: `https://github.com/advisories/GHSA-${id}`,
  range: '<2',
});
const auditReport = (packages) => ({
  auditReportVersion: 2,
  vulnerabilities: Object.fromEntries(
    Object.entries(packages).map(([name, via]) => [name, { name, via, fixAvailable: true }]),
  ),
});
const audit = (all, production) =>
  parseAudit('backend', JSON.stringify({ all: auditReport(all), production: auditReport(production) }));

test('audit keeps production and development packages apart', () => {
  const result = audit(
    { web: [advisory('a', 'high')], runner: [advisory('b', 'critical')] },
    { web: [advisory('a', 'high')] },
  );
  assert.equal(result.status, 'ok');
  assert.deepEqual(
    result.items.map(({ check, place }) => [check, place]),
    [['security-audit-backend', 'web'], ['security-audit-backend', 'runner']],
  );
  assert.match(titles(result)[0], /^production, high: web/);
  assert.match(titles(result)[1], /^development, critical: runner/);
  assert.deepEqual(result.figures, {
    production: { critical: 0, high: 1, moderate: 0, low: 0, info: 0 },
    development: { critical: 1, high: 0, moderate: 0, low: 0, info: 0 },
  });
});

test('audit makes one item of a package, with its worst advisory first', () => {
  const via = [advisory('a', 'low'), advisory('b', 'high'), advisory('b', 'high'), 'other'];
  const result = audit({ web: via }, {});
  assert.equal(result.items.length, 1);
  assert.match(titles(result)[0], /high: web: problem b \(GHSA-b\) and 1 more/);
});

test("audit doesn't say a package's name twice", () => {
  const result = audit({ web: [advisory('a', 'high', 'Web: reads too much')] }, {});
  assert.match(titles(result)[0], /^development, high: web: reads too much \(GHSA-a\);/);
});

test('audit lists the vulnerable package, not those that only depend on it', () => {
  const result = audit({ web: ['deep'], deep: [advisory('a', 'low')] }, {});
  assert.deepEqual(result.items.map((item) => item.place), ['deep']);
});

test('audit reports a problem that only the development copy of a production package has', () => {
  const result = audit({ web: [advisory('a', 'low'), advisory('b', 'high')] }, { web: [advisory('a', 'low')] });
  assert.deepEqual(titles(result).map((title) => title.split(':')[0]), ['production, low', 'development, high']);
  assert.equal(new Set(ids(result)).size, 2);
});

test('an audit item is new when its package gets worse or gets one more advisory', () => {
  const before = audit({ web: [advisory('a', 'high')] }, {});
  const more = audit({ web: [advisory('a', 'high'), advisory('b', 'low')] }, {});
  const worse = audit({ web: [advisory('a', 'critical')] }, {});
  assert.notDeepEqual(ids(more), ids(before));
  assert.notDeepEqual(ids(worse), ids(before));
});

test('a second advisory of the same severity is a new item, also when the old one was dismissed', () => {
  const facts = (result) => ({ checks: { 'security-audit-backend': result } });
  const before = audit({ web: [advisory('a', 'high')] }, {});
  const after = audit({ web: [advisory('a', 'high'), advisory('b', 'high')] }, {});
  for (const dismissed of [[], ids(before)]) {
    assert.deepEqual(compareRounds(facts(before), facts(after), dismissed).new, after.items);
  }
});

test("an audit item keeps its ID when only the order, the title or the fix of its advisories changes", () => {
  const [a, b] = [advisory('a', 'high'), advisory('b', 'high')];
  const before = audit({ web: [a, b] }, {});
  assert.deepEqual(ids(audit({ web: [b, { ...a, title: 'reworded' }, a] }, {})), ids(before));
});

test("an advisory without a GHSA address counts by npm's number, and one with neither isn't skipped", () => {
  const numbered = (source) => ({ ...advisory('a', 'high'), url: 'https://example.com/advisory', source });
  const one = audit({ web: [numbered(1)] }, {});
  const two = audit({ web: [numbered(1), numbered(2)] }, {});
  assert.match(titles(one)[0], /\(npm 1\)/);
  assert.match(titles(two)[0], /and 1 more/);
  assert.notDeepEqual(ids(two), ids(one));
  assert.equal(audit({ web: [numbered(undefined)] }, {}).status, 'not-checked');
});

test('audit is not checked when either half is an error', () => {
  const good = auditReport({});
  const bad = { message: 'request failed', error: { code: 'ENOTFOUND', summary: '' } };
  for (const halves of [{ all: bad, production: good }, { all: good, production: bad }, { all: good }]) {
    assert.equal(parseAudit('backend', JSON.stringify(halves)).status, 'not-checked');
  }
});

// --- Semgrep ---------------------------------------------------------------------------------

const finding = (extra = {}) => ({
  check_id: 'javascript.lang.audit.eval-used',
  path: 'backend/src/a.ts',
  start: { line: 10 },
  codeHash: 'aaaa',
  extra: { severity: 'WARNING', message: 'Found hunter2', metadata: { vulnerability_class: ['Code Injection'] } },
  ...extra,
});
const semgrep = (results, extra = {}) =>
  parseSemgrep(JSON.stringify({ results, errors: [], paths: { scanned: ['backend/src/a.ts'] }, ...extra }));

test('semgrep says the rule, the file and the type of problem, and nothing it matched', () => {
  const result = semgrep([finding({ extra: { ...finding().extra, lines: 'const p = "hunter2"' } })]);
  assert.deepEqual(
    result.items.map(({ check, title, place }) => ({ check, title, place })),
    [{ check: 'security-code', title: 'warning: eval-used (Code Injection), line 10', place: 'backend/src/a.ts' }],
  );
  assert.doesNotMatch(JSON.stringify(result), /hunter2/);
  assert.deepEqual(result.figures, { findings: 1, filesScanned: 1, filesPartlyRead: 0 });
});

test('semgrep keeps the ID of code that moved, and tells occurrences apart', () => {
  const before = semgrep([finding(), finding({ codeHash: 'bbbb' }), finding({ start: { line: 20 } })]);
  const after = semgrep([
    finding({ start: { line: 60 } }),
    finding({ codeHash: 'bbbb', start: { line: 70 } }),
    finding({ start: { line: 80 } }),
  ]);
  assert.deepEqual(ids(after), ids(before));
  assert.equal(new Set(ids(before)).size, 3);
});

test('semgrep is not checked when it failed or read no file, but only says so for part of a file', () => {
  assert.equal(semgrep([], { errors: [{ level: 'error', type: 'SemgrepError' }] }).status, 'not-checked');
  assert.equal(semgrep([], { paths: { scanned: [] } }).status, 'not-checked');
  const partly = semgrep([], { errors: [{ level: 'warn', path: 'a.ts' }, { level: 'warn', path: 'a.ts' }] });
  assert.equal(partly.status, 'ok');
  assert.equal(partly.figures.filesPartlyRead, 1);
});

test('semgrep is not checked when a finding came without its hash', () => {
  assert.equal(semgrep([finding({ codeHash: undefined })]).status, 'not-checked');
});

// --- Knip ------------------------------------------------------------------------------------

const knip = (...issues) => parseKnip('frontend', JSON.stringify({ issues }));

test('knip names each unused thing and where it is', () => {
  const result = knip(
    { file: 'src/old.ts', files: [{ name: 'src/old.ts' }], exports: [] },
    { file: 'src/a.ts', files: [], exports: [{ name: 'sum', line: 3 }], types: [{ name: 'Sum', line: 9 }] },
    { file: 'package.json', dependencies: [{ name: 'left-pad' }] },
  );
  assert.deepEqual(
    result.items.map(({ title, place }) => [title, place]),
    [
      ['unused file', 'frontend/src/old.ts'],
      ['unused export: sum, line 3', 'frontend/src/a.ts'],
      ['unused exported type: Sum, line 9', 'frontend/src/a.ts'],
      ['unused dependency: left-pad', 'frontend/package.json'],
    ],
  );
  assert.ok(result.items.every((item) => item.check === 'dead-code-frontend'));
  assert.deepEqual(result.figures, { files: 1, exports: 1, types: 1, dependencies: 1 });
});

test('knip keeps the ID of an export that moved', () => {
  const at = (line) => knip({ file: 'src/a.ts', exports: [{ name: 'sum', line }, { name: 'max', line: line + 1 }] });
  assert.deepEqual(ids(at(3)), ids(at(40)));
  assert.equal(new Set(ids(at(3))).size, 2);
});

test('knip tells members of two enums apart', () => {
  const enumMembers = [{ name: 'None', namespace: 'Colour' }, { name: 'None', namespace: 'Size' }];
  assert.equal(new Set(ids(knip({ file: 'src/a.ts', enumMembers }))).size, 2);
});

test('knip gives one item to a group, whichever of its names comes first', () => {
  // The real shape: a list of groups, where every other kind is a list of things.
  const pair = [{ name: 'sum', line: 3, col: 14, pos: 40 }, { name: 'add', line: 9, col: 14, pos: 90 }];
  const issue = (group) => ({ file: 'src/a.ts', exports: [{ name: 'old', line: 1 }], duplicates: [group] });
  const result = knip(issue(pair));
  assert.deepEqual(titles(result), ['unused export: old, line 1', 'one export under several names: add, sum, line 3']);
  assert.deepEqual(result.figures, { exports: 1, duplicates: 1 });
  assert.deepEqual(ids(knip(issue(pair.toReversed()))), ids(result));
});

test('knip finding nothing is a good result', () => {
  assert.deepEqual(knip(), { status: 'ok', items: [], figures: {} });
});

// --- jscpd -----------------------------------------------------------------------------------

const clone = (first, second, fragment = 'const a = 1;\n  return a;') => ({
  format: 'typescript',
  lines: 12,
  fragment,
  firstFile: { name: first[0], start: first[1] },
  secondFile: { name: second[0], start: second[1] },
});
const jscpd = (...duplicates) =>
  parseJscpd(
    JSON.stringify({
      thresholds: { lines: 10, tokens: 75 },
      report: {
        duplicates,
        statistics: { total: { sources: 9, clones: duplicates.length, duplicatedLines: 12, percentage: 1.23456 } },
      },
    }),
  );

test('jscpd names both places and its thresholds, and none of the code', () => {
  const result = jscpd(clone(['b.ts', 5], ['a.ts', 70]));
  assert.deepEqual(
    result.items.map(({ check, title, place }) => ({ check, title, place })),
    [{ check: 'duplication', title: '12 copied lines: line 70, and b.ts line 5', place: 'a.ts' }],
  );
  assert.doesNotMatch(JSON.stringify(result), /return/);
  assert.deepEqual(result.figures, { blocks: 1, lines: 12, percentage: 1.23, minLines: 10, minTokens: 75 });
});

test('jscpd keeps the ID of a block that moved, was reformatted or is told the other way round', () => {
  const before = jscpd(clone(['a.ts', 1], ['b.ts', 5]));
  assert.deepEqual(ids(jscpd(clone(['a.ts', 90], ['b.ts', 95]))), ids(before));
  assert.deepEqual(ids(jscpd(clone(['b.ts', 5], ['a.ts', 1]))), ids(before));
  assert.deepEqual(ids(jscpd(clone(['a.ts', 1], ['b.ts', 5], 'const a = 1; return a;'))), ids(before));
});

test('jscpd tells two blocks of the same files apart', () => {
  const result = jscpd(clone(['a.ts', 1], ['b.ts', 5]), clone(['a.ts', 40], ['b.ts', 50], 'other()'));
  assert.equal(new Set(ids(result)).size, 2);
});

test('jscpd that read no file is not checked', () => {
  const report = { duplicates: [], statistics: { total: { sources: 0 } } };
  const result = parseJscpd(JSON.stringify({ thresholds: { lines: 10, tokens: 75 }, report }));
  assert.deepEqual(result, { status: 'not-checked', reason: 'jscpd read no file' });
});

// --- all -------------------------------------------------------------------------------------

test('empty, cut-off and unexpected output is not checked, and its text is not repeated', () => {
  const parsers = {
    audit: (text) => parseAudit('backend', text),
    semgrep: parseSemgrep,
    knip: (text) => parseKnip('backend', text),
    jscpd: parseJscpd,
  };
  for (const [name, parse] of Object.entries(parsers)) {
    for (const text of ['', ' \n', '{"results": [{"hunter2', 'hunter2', 'null', '[]', '{}', '{"error":"hunter2"}']) {
      const result = parse(text);
      assert.equal(result.status, 'not-checked', `${name}: ${text}`);
      assert.ok(result.reason);
      assert.doesNotMatch(result.reason, /hunter2/);
    }
  }
});
