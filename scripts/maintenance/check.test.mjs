import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkRound } from './check.mjs';
import { renderFindings } from './findings.mjs';

const REPORT = 'docs/maintenance/reports/2027-01-02.md';
const FACTS = 'docs/maintenance/facts/2027-01-02.json';
const FINDINGS = 'docs/maintenance/findings.md';
const facts = JSON.stringify({ schema: 1, round: '2027-01-02', date: '2027-01-02', checks: {} });

const good = `# Maintenance report, 2 January 2027

## Needs you

1. One thing.
   - its detail
2. Another.

## Since last

3 new

## Sessions

Fine.

## Explored

Nothing found.

## Suggested

None.

## Details

### Security
`;

const round = ({ text = good, changedFiles = [], texts = {}, ...rest } = {}) => ({
  changedFiles: [REPORT, FACTS, ...changedFiles],
  report: { round: '2027-01-02', text },
  facts,
  findings: undefined,
  findingsBefore: '',
  reports: ['2027-01-02'],
  staged: [],
  unstaged: [],
  committed: [],
  log: '',
  commits: '',
  texts: { [REPORT]: text, [FACTS]: facts, ...texts },
  ...rest,
});
const refuses = (input, ...patterns) => {
  const problems = checkRound(input);
  assert.equal(problems.length, patterns.length, problems.join('\n'));
  patterns.forEach((pattern, index) => assert.match(problems[index], pattern));
};

test('a good round passes', () => {
  assert.deepEqual(checkRound(round()), []);
  assert.deepEqual(checkRound(round({ findings: renderFindings([]) })), []);
});

test('a change outside docs/maintenance/ is named', () => {
  refuses(
    round({
      changedFiles: ['backend/src/a.ts', 'docs/maintenance.md', FINDINGS],
      texts: { [FINDINGS]: '' },
    }),
    /backend\/src\/a\.ts/,
    /docs\/maintenance\.md/,
  );
});

test('each missing part is named', () => {
  for (const part of ['Needs you', 'Since last', 'Sessions', 'Explored', 'Suggested', 'Details']) {
    for (const instead of ['', `### ${part}\n`]) {
      const problems = checkRound(round({ text: good.replace(`## ${part}\n`, instead) }));
      assert.ok(
        problems.some((problem) => problem.endsWith(`the part "## ${part}" is missing`)),
        part,
      );
    }
  }
});

test('parts twice or out of order are refused', () => {
  refuses(round({ text: `${good}\n## Sessions\n` }), /"## Sessions" .*twice/);
  const other = { Sessions: 'Explored', Explored: 'Sessions' };
  const swapped = good.replace(/## (Sessions|Explored)/g, (_, part) => `## ${other[part]}`);
  refuses(round({ text: swapped }), /order/);
});

test('the first page has at most 60 lines', () => {
  const above = good.split('\n').indexOf('## Details');
  const withLines = (count) => good.replace('## Details', `${'more\n'.repeat(count - above)}## Details`);
  assert.deepEqual(checkRound(round({ text: withLines(60) })), []);
  refuses(round({ text: withLines(61) }), /61 lines.*60/);
});

test('"Needs you" has at most five items', () => {
  const withItems = (marks) =>
    good.replace('1. One thing.\n   - its detail\n2. Another.\n', marks.map((mark) => `${mark} x\n   - y\n`).join(''));
  assert.deepEqual(checkRound(round({ text: withItems(['1.', '2.', '3.', '4.', '5.']) })), []);
  refuses(round({ text: withItems(['1.', '2.', '3.', '4.', '5.', '6.']) }), /6 items.*5/);
  refuses(round({ text: good.replace('1. One', `${' 1. x\n'.repeat(6)}1. One`) }), /8 items/);
  refuses(round({ text: good.replace('1. One', `${'   1. x\n'.repeat(6)}1. One`) }), /8 items/);
});

test('"Needs you" holds only numbered items and what continues them', () => {
  const withContent = (content) => round({ text: good.replace(/1\. One[^]*?2\. Another\.\n/, content) });
  for (const content of [
    '',
    'Nothing.\n',
    '1. One\nwrapped without an indent\n2. Two\n',
    '1. One\n\n   A paragraph.\n\n   - a detail\n     1. deeper\n',
    '10) Ten\n    - a detail\n',
  ]) {
    assert.deepEqual(checkRound(withContent(content)), [], content);
  }
  for (const content of [
    '- a\n- b\n',
    'A plain paragraph.\n',
    '1. One\n\nA paragraph after it.\n',
    '1. One\n - a bullet that ends the list\n',
    'Nothing.\n\n1. One\n',
    'Nothing.\n\nBut also this.\n',
    '### More\n',
  ]) {
    refuses(withContent(content), /line \d+ .*numbered item/);
  }
});

test('an ID under "Needs you" that nothing knows is refused by name', () => {
  const known = JSON.stringify({
    schema: 1,
    date: '2027-01-02',
    checks: { disk: { status: 'ok', items: [{ id: 'disk-1' }] }, ci: { status: 'not-checked', lastItems: [{ id: 'ci-1' }] } },
  });
  const naming = (ids, extra) =>
    round({
      text: good.replace('One thing.', `One thing (${ids}).`),
      facts: known,
      findings: renderFindings([row('docs-a', 'gone')]),
      ...extra,
    });
  assert.deepEqual(checkRound(naming('`disk-1`, `ci-1`, `docs-a`')), []);
  refuses(naming('`disk-1`, `disk-2`, `docs-b`'), /"## Needs you" names disk-2, docs-b,/);
  refuses(naming('`docs-a`', { findings: undefined }), /names docs-a,/);
  // Without them nobody can tell which IDs are known.
  refuses(naming('`disk-2`', { facts: '{' }), /facts\/2027-01-02\.json/);
  refuses(naming('`disk-2`', { findings: 'A note.' }), /findings\.md/);
});

test('a round without its own report or facts is refused', () => {
  refuses(round({ report: null }), /no report/);
  refuses({ ...round(), changedFiles: [FACTS] }, /2027-01-02\.md.*not.* this round/);
  refuses({ ...round({ facts: undefined }), changedFiles: [REPORT] }, /facts\/2027-01-02\.json.*missing/);
  refuses(round({ facts: '{"schema": 1' }), /facts\/2027-01-02\.json/);
});

test('a deleted file of a round is named', () => {
  const old = 'docs/maintenance/reports/2026-12-26.md';
  const oldFacts = 'docs/maintenance/facts/2026-12-26.json';
  refuses(
    round({ changedFiles: [old, oldFacts, FINDINGS] }),
    /reports\/2026-12-26\.md is deleted/,
    /facts.*deleted/,
    /findings.*deleted/,
  );
  const texts = { [REPORT]: good };
  refuses({ ...round({ facts: undefined }), texts }, /facts\/2027-01-02\.json is deleted/);
});

test('changed facts without a report of the same name are refused', () => {
  const other = 'docs/maintenance/facts/2027-01-02-2.json';
  refuses(round({ changedFiles: [other], texts: { [other]: facts } }), /2027-01-02-2\.json has no report/);
  assert.deepEqual(
    checkRound(round({ changedFiles: [other], texts: { [other]: facts }, reports: ['2027-01-02', '2027-01-02-2'] })),
    [],
  );
});

test('a file staged with other content than on disk is refused', () => {
  refuses(round({ staged: [REPORT, FACTS], unstaged: [REPORT, 'a.ts'] }), /reports\/2027-01-02\.md is staged/);
  assert.deepEqual(checkRound(round({ staged: [REPORT, FACTS] })), []);
  assert.deepEqual(checkRound(round({ unstaged: [REPORT, FACTS] })), []);
});

test('a findings.md that would lose rows is refused', () => {
  refuses(round({ findings: '# Maintenance findings\n\nA note.\n' }), /findings\.md/);
});

const row = (id, status = 'open', title = 'A title') => ({
  id,
  check: 'docs',
  title,
  place: 'a.md',
  firstReport: '2026-12-26',
  status,
});
const findingsFrom = (before, after) =>
  round({ findingsBefore: renderFindings(before), findings: renderFindings(after) });

test('a finding that is missing since the merge base is refused', () => {
  refuses(findingsFrom([row('a'), row('b', 'dismissed'), row('c', 'gone')], [row('c', 'gone')]), /row a .*missing/, /row b .*missing/);
});

test('a dismissed finding that changed is refused', () => {
  for (const changed of [row('a', 'open'), row('a', 'gone'), row('a', 'dismissed', 'Another title')]) {
    refuses(findingsFrom([row('a', 'dismissed')], [changed]), /row a .*dismissed.*changed/);
  }
});

test('other changes of findings.md pass', () => {
  const before = [row('a'), row('b', 'gone'), row('c', 'dismissed')];
  const after = [row('c', 'dismissed'), row('a', 'gone', 'Reworded'), row('b', 'open'), row('d')];
  assert.deepEqual(checkRound(findingsFrom(before, after)), []);
});

test("a merge base whose findings.md can't be read is refused", () => {
  refuses(round({ findingsBefore: 'A note.\n', findings: renderFindings([]) }), /merge base.*findings\.md/);
});

// Built from pieces, so that GitHub's push protection doesn't take this file for a leak.
const filler = 'a1B2c3D4'.repeat(6);
const SECRETS = {
  'private key': ['-----BEGIN RSA PRIVATE' + ' KEY-----', '-----BEGIN PRIVATE' + ' KEY-----'],
  'GitHub token': ['ghp' + `_${filler}`, 'gho' + `_${filler}`, 'ghs' + `_${filler}`, 'github' + `_pat_${filler}`],
  'Anthropic key': ['sk-' + `ant-api03-${filler}`],
  'AWS key ID': ['AKIA' + 'ABCDEFGH12345678', 'ASIA' + 'ABCDEFGH12345678'],
  'npm token': ['npm' + `_${filler.slice(0, 36)}`],
  'URL with a password': [
    'postgres://' + 'user:hunter2@db:5432/x',
    'redis://' + ':hunter2@cache',
    'postgres://' + 'u:p/ss@h/x',
    'postgres://' + 'u:$ecret99x@h/x',
  ],
  'password or secret with its value': [
    'NOSA_' + 'PASSWORD=hunter2',
    '`NOSA_' + 'PASSWORD`: `hunter2`',
    'export JWT_' + 'SECRET="hunter2"',
    '{\\"pass' + 'word\\": \\"hunter2\\"}',
    'Server=x;Pass' + 'word=hunter2;',
    'api' + 'Key: "hunter2"',
    ...['$ecret99x', '*abc123x', '(abc123x', '.abc123x', '<abc>123x', '***123x', '[removed]123x', '…abc123x'].map(
      (value) => `NOSA_${'PASS'}WORD=${value}`,
    ),
    `NOSA_${'PASS'}WORD="[abc123x"`,
    `nosa_${'pass'}word: hunter2`,
    `nosa_${'pass'}word: $ecret99x`,
    `Pass${'word'}=$ecret99x;`,
    `nosaPass${'word'}: hunter2`,
    `nosa_${'pass'}word = hunter2`,
  ],
};

test('a secret is reported by file, line and kind, never by its text', () => {
  for (const [kind, samples] of Object.entries(SECRETS)) {
    for (const sample of samples) {
      const problems = checkRound(round({ texts: { [FACTS]: `{\n"title": "x ${sample} y"\n}` } }));
      assert.deepEqual(
        problems,
        [`${FACTS} line 2 looks like it holds a secret: ${kind}; reword it, or write [removed]`],
        sample,
      );
    }
  }
});

test('a password that is a whole line or a whole text is found without quotes', () => {
  const [low, high] = ['pass' + 'word', 'Pass' + 'word'];
  for (const line of [
    `${low}: hunter2`,
    `${high} = hunter2`,
    `- ${low}: hunter2`,
    `  ${low}: $ecret99x,`,
    `"a": "${low}: hunter2",`,
    `the \`${low}: hunter2\` line`,
  ]) {
    assert.match(checkRound(round({ texts: { [FACTS]: line } })).join(), /line 1 .*password or secret/, line);
  }
});

test('a password in a longer line is refused', () => {
  const [low, high] = ['pass' + 'word', 'Pass' + 'word'];
  const nosa = `NOSA_${'PASS'}WORD`;
  const url = 'postgres' + '://';
  const lines = [
    `Server=x; ${high} = hunter2; Encrypt=true`,
    `Server=x; ${high} = hunter; Encrypt=true`,
    `log in with ${low}: hunter2`,
    `log in with ${low}: hunt!er`,
    `user: sa, ${low}: hunter2`,
    `| ${low}: hunter2 |`,
    `**${low}**: hunter2`,
    `**${high}:** hunter2`,
    `${low}: hunter2 # dev`,
    `1. ${low}: hunter2`,
    `db.${low}: hunter2`,
    `"title": "log: ${low}: hunter2"`,
    `the api${'-'}key: a1b2c3`,
    `${nosa}=[removed],abc123x`,
    `${nosa}=***;abc123x`,
    `${nosa}=$A)abc123`,
    `${nosa}="[removed] abc123x"`,
    `${nosa}=***"abc123x"`,
    `${nosa}=ab"cdefgh`,
    `${low}: "my pass phrase"`,
    `${url}u:123,abc@h/x`,
    `${url}u:1;abc@h/x`,
    `${url}u:123#abc@h/x`,
    `${url}u:123/ss@h/x`,
    `${url}<user>:hunter2@h`,
    `${url}u:p'ss@h`,
    `${url}u:[removed]x@h`,
    `${url}u:$A@bc@h`,
    `https${'://'}u:123,abc@h/x`,
  ];
  for (const line of lines) {
    const problems = checkRound(round({ texts: { [FACTS]: line } }));
    assert.equal(problems.length, 1, `${line} gave ${problems.length}`);
    assert.match(problems[0], /line 1 looks like/);
  }
});

test('what only talks about secrets passes', () => {
  const text = [
    'Never print `NOSA_PASSWORD`, nor NOSA_PASSWORD= in an example.',
    'NOSA_PASSWORD=[removed], NOSA_PASSWORD=<value>, NOSA_PASSWORD=$OTHER and GH_TOKEN: ***',
    '"outputTokens": 1234, "url": "http://localhost:3000/a", "mail": "a@b.c"',
    'see https://localhost:3000/@scope/name and [x](http://localhost:3000), or a@b.c',
    'a password field, a token: it expires, and postgres://user:<password>@db',
    'password: [removed]',
    '{\\"password\\": \\"[removed]\\"} and "secret": "***",',
    'http://localhost:3000/a@b, https://localhost:8443/x?mail=a@b.c',
    'NOSA_PASSWORD=${NOSA_PASSWORD}; NOSA_PASSWORD="…", `nosa_password`: `***`, nosa_password: <your value>.',
    'postgres://u:[removed]@h/x postgres://u:${DB_PASSWORD}@h/x postgres://u:$DB_PASSWORD@h postgres://u:***@h',
    'npm_config_cache, task-antenna, github_pat_ and ghp_ are prefixes',
  ].join('\n');
  assert.deepEqual(checkRound(round({ texts: { [FACTS]: text } })), []);
});

test('a number after "token" is a count, but not in an environment variable or with more behind it', () => {
  const counts = [
    'Input token: 12,345',
    '- Output token: 1234567.',
    '**Token:** 12,345 (cached: 9)',
    '| token: 12.5 | tokens = 4,000 |',
    '"input_token": 12345,',
    'OUTPUT TOKENS: 12,345',
  ];
  assert.deepEqual(checkRound(round({ texts: { [FACTS]: counts.join('\n') } })), []);
  const secrets = [
    'Input token: 12,345abc',
    'Input token: 12345-678',
    'Input token: "12345678"',
    `NOSA_${'TOK'}EN=12345678`,
    `Input token: 12,345, ${'pass'}word: hunter2`,
    `${'pass'}word: 12345`,
  ];
  for (const line of secrets) {
    const problems = checkRound(round({ texts: { [FACTS]: line } }));
    assert.equal(problems.length, 1, `${line} gave ${problems.length}`);
    assert.match(problems[0], /password or secret/);
  }
});

test('every problem is listed at once', () => {
  assert.equal(checkRound(round({ text: '# Empty\n', changedFiles: ['a.ts'] })).length, 7);
});

/** The output of the Makefile's git log for commits that add `lines` to `path`. */
const commitOf = (sha, path, lines) =>
  [
    `\0${sha.repeat(40)}`,
    '',
    `diff --git a/${path} b/${path}`,
    'index 1..2 100644',
    `--- a/${path}`,
    `+++ b/${path}`,
    `@@ -3 +7,${lines.length} @@ context`,
    `-gone ${'pass'}word=hunter2`,
    ...lines.map((line) => `+${line}`),
    '',
  ].join('\n');

test('a secret that a commit adds is refused, though a later one removes it', () => {
  const secret = `nosa_${'pass'}word: hunter2`;
  const log = [
    commitOf('b', REPORT, ['fine', '++ b/other.md']),
    commitOf('a', REPORT, ['fine', '++ b/other.md', secret, secret]),
  ].join('');
  const problems = checkRound(round({ log }));
  assert.equal(problems.length, 2, problems.join('\n'));
  assert.match(problems[0], /^commit aaaaaaaaaa adds .*reports\/2027-01-02\.md line 9, .*: password or secret.*amend/);
  assert.doesNotMatch(problems.join(), /hunter2/);
  assert.deepEqual(checkRound(round({ log: commitOf('b', REPORT, ['fine']) })), []);
});

/** One commit in the output of the Makefile's other git log. */
const messageOf = (sha, message, paths) => `\0${sha.repeat(40)}\n${message}\n\x01\n\n${paths.join('\n')}\n`;

test('a secret in a commit message is refused', () => {
  const commits = [
    messageOf('b', 'docs(maintenance): report 2027-01-02\n\nInput token: 12,345\n', [REPORT, FACTS]),
    messageOf('a', `docs: x\n\nnosa_${'pass'}word: hunter2\n`, [REPORT]),
  ].join('');
  const problems = checkRound(round({ commits }));
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.match(problems[0], /^the message of commit aaaaaaaaaa, line 3, .*: password or secret.*amend/);
  assert.doesNotMatch(problems[0], /hunter2/);
});

test('a commit that touches a path elsewhere is refused, though a later one reverts it', () => {
  const commits = [
    messageOf('b', 'revert', ['backend/src/a.ts']),
    messageOf('a', 'an odd \x01\nmessage', [REPORT, 'backend/src/a.ts', '"docs/maintenance/\\t.md"']),
    messageOf('c', 'empty', []),
  ].join('');
  refuses(
    round({ commits }),
    /^commit bbbbbbbbbb touches backend\/src\/a\.ts, outside docs\/maintenance\//,
    /^commit aaaaaaaaaa touches backend/,
    /^commit aaaaaaaaaa touches "docs/,
  );
  // What still differs is named once, as a changed file.
  const reverted = { commits: messageOf('a', 'x', ['a.ts']), changedFiles: ['a.ts'] };
  refuses(round(reverted), /^a\.ts is outside/);
});

test('a committed file that differs on disk is refused, unless the difference is staged', () => {
  refuses(
    round({ committed: [REPORT, FACTS], unstaged: [REPORT, 'a.ts'] }),
    /reports\/2027-01-02\.md is committed, but/,
  );
  assert.deepEqual(checkRound(round({ committed: [REPORT], staged: [REPORT] })), []);
  refuses(round({ committed: [REPORT], staged: [REPORT], unstaged: [REPORT] }), /is staged, but/);
});
