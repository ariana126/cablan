import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadMap, selectFloor, checkSelection } from './select.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = join(here, '..', '..');
const map = loadMap(join(here, 'areas.json'));
const floorOf = (files) => selectFloor(files, map).floor;
const dirs = (path) => readdirSync(join(repo, path)).filter((name) => statSync(join(repo, path, name)).isDirectory());

test('a finance module change selects finance only', () => {
  assert.deepEqual(floorOf(['backend/src/modules/finance/domain/x.ts']), ['finance']);
});

test('shared code wins over every area', () => {
  assert.equal(floorOf(['backend/src/modules/finance/domain/x.ts', 'backend/src/framework/a.ts']), 'all');
});

test('a file no rule matches means the full suite', () => {
  assert.equal(floorOf(['some/new/top-level.txt']), 'all');
});

test('docs and Claude settings select nothing', () => {
  assert.deepEqual(floorOf(['docs/a.md', '.claude/x.json', 'README.md', 'backend/src/modules/boms/CLAUDE.md']), []);
});

test('a unit spec selects nothing', () => {
  assert.deepEqual(floorOf(['backend/src/modules/boms/domain/bom.spec.ts']), []);
});

test('a migration follows the schema file changed with it', () => {
  const withSchema = floorOf([
    'backend/prisma/migrations/20261209_x/migration.sql',
    'backend/prisma/schema/boms.prisma',
  ]);
  assert.deepEqual(withSchema, floorOf(['backend/src/modules/boms/domain/x.ts']));
});

test('a migration without a schema change means the full suite', () => {
  assert.equal(floorOf(['backend/prisma/migrations/20261209_x/migration.sql']), 'all');
});

test('the shared schema config means the full suite', () => {
  assert.equal(floorOf(['backend/prisma/schema/_config.prisma']), 'all');
});

test('the generated API spec copies select nothing of their own', () => {
  assert.deepEqual(floorOf(['backend/docs/openapi.json', 'backend/docs/openapi.yaml', 'frontend/api/openapi.json']), []);
});

test('the route file selects authentication and home', () => {
  assert.deepEqual(floorOf(['frontend/src/app/app.routes.ts']), ['authentication', 'home']);
});

test('the rest of the app shell means the full suite', () => {
  assert.equal(floorOf(['frontend/src/app/app.config.ts']), 'all');
});

test('a feature file selects its own area', () => {
  assert.deepEqual(floorOf(['acceptance-tests/specs/finance/x.feature']), ['finance']);
});

test('reasons name the file behind each area', () => {
  const { reasons } = selectFloor(['backend/src/modules/finance/a.ts', 'frontend/src/app/app.routes.ts'], map);
  assert.deepEqual(reasons.finance, ['backend/src/modules/finance/a.ts']);
  assert.deepEqual(reasons.home, ['frontend/src/app/app.routes.ts']);
});

test('reasons for a full run name the files that forced it', () => {
  const { reasons } = selectFloor(['backend/src/framework/a.ts'], map);
  assert.deepEqual(reasons.all, ['backend/src/framework/a.ts']);
});

test('a selection covering the floor passes', () => {
  assert.deepEqual(checkSelection(['finance'], ['finance', 'home'], map), { ok: true, missing: [], unknown: [] });
});

test('a selection missing a floor area fails and names it', () => {
  assert.deepEqual(checkSelection(['finance', 'home'], ['finance'], map), { ok: false, missing: ['home'], unknown: [] });
});

test('an empty selection fails a non-empty floor', () => {
  assert.equal(checkSelection(['finance'], [], map).ok, false);
});

test('a full floor needs a full selection', () => {
  assert.equal(checkSelection('all', ['finance'], map).ok, false);
  assert.deepEqual(checkSelection('all', ['finance'], map).missing, ['all']);
  assert.equal(checkSelection('all', 'all', map).ok, true);
});

test('an unknown area fails the selection', () => {
  assert.deepEqual(checkSelection([], ['fiance'], map), { ok: false, missing: [], unknown: ['fiance'] });
});

test('the map names exactly the areas under acceptance-tests/specs', () => {
  const specs = dirs('acceptance-tests/specs').sort();
  assert.deepEqual([...map.areas].sort(), specs);
  for (const rule of map.rules) {
    if (Array.isArray(rule.areas)) for (const area of rule.areas) assert.ok(specs.includes(area), `${area} in ${rule.paths}`);
  }
});

test('every backend module and frontend feature has a rule of its own', () => {
  const folders = [
    ...dirs('backend/src/modules').map((m) => `backend/src/modules/${m}/x.ts`),
    ...dirs('frontend/src/app/features').map((f) => `frontend/src/app/features/${f}/x.ts`),
  ];
  for (const file of folders) {
    assert.ok(map.rules.some((rule) => rule.paths.some((glob) => matches(file, glob))), `no rule for ${file}`);
  }
});

import { matchesGlob as matches } from 'node:path';

// The command-line interface, as `make acceptance-scope` drives it.
import { spawnSync } from 'node:child_process';

const cli = (stdin, ...args) =>
  spawnSync(process.execPath, [join(here, 'acceptance-scope.mjs'), ...args], { input: stdin, encoding: 'utf8' });

test('cli prints the floor and the files behind it', () => {
  const run = cli('backend/src/modules/finance/a.ts\n');
  assert.equal(run.status, 0);
  assert.equal(run.stdout.split('\n')[0], 'floor: finance');
  assert.match(run.stdout, /finance: backend\/src\/modules\/finance\/a\.ts/);
});

test('cli prints (none) for an empty change', () => {
  assert.equal(cli('').stdout.split('\n')[0], 'floor: (none)');
});

test('cli check fails and names a missing area', () => {
  const run = cli('backend/src/modules/finance/a.ts\nfrontend/src/app/app.routes.ts\n', '--check', 'finance');
  assert.equal(run.status, 1);
  assert.match(run.stdout, /missing: authentication home/);
});

test('cli check passes a full selection', () => {
  assert.equal(cli('backend/src/framework/a.ts\n', '--check', 'all').status, 0);
});

test('cli check with an empty selection fails a non-empty floor', () => {
  assert.equal(cli('backend/src/modules/finance/a.ts\n', '--check', '').status, 1);
});

test('cli check names an unknown area', () => {
  const run = cli('', '--check', 'fiance');
  assert.equal(run.status, 1);
  assert.match(run.stdout, /unknown: fiance/);
});

test('cli json gives the floor and reasons', () => {
  const parsed = JSON.parse(cli('backend/src/modules/finance/a.ts\n', '--json').stdout);
  assert.deepEqual(parsed.floor, ['finance']);
  assert.deepEqual(parsed.reasons.finance, ['backend/src/modules/finance/a.ts']);
});
