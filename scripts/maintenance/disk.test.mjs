import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readDisk } from './disk.mjs';

const GB = 1e9;
const anonymous = (letter) => letter.repeat(64);
const kb = (gigabytes) => (gigabytes * GB) / 1024;
const df = (free) =>
  `Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/x ${kb(100)} 0 ${kb(free)} 1% /\n`;
const outputs = {
  free: df(50),
  folders: `${kb(2)}\t~/.npm\n10\t~/.cache\n`,
  images: JSON.stringify([
    { size: 3 * GB, shared: GB, containers: 1 },
    { size: 5 * GB, shared: 2 * GB, containers: 0 },
  ]),
  containers: JSON.stringify([
    { state: 'running', volumes: ['cablan-db', anonymous('a')] },
    { state: 'exited', volumes: ['cablan-old'] },
    { state: 'paused', volumes: ['cablan-paused'] },
  ]),
  buildCache: JSON.stringify([
    { size: 4 * GB, shared: false, inUse: false },
    { size: GB, shared: true, inUse: false },
  ]),
  volumes: [
    'cablan-db',
    'cablan-paused',
    'cablan-old',
    'cablan-left',
    'private-thing',
    anonymous('a'),
    anonymous('b'),
    anonymous('c'),
  ].join('\n'),
  volumeSizes: JSON.stringify({
    'cablan-db': 3 * GB,
    'cablan-old': 1,
    'cablan-left': 2 * GB,
    [anonymous('b')]: GB,
    [anonymous('c')]: GB,
  }),
  branches: [
    '2025-12-01\trefs/heads/wip/old',
    '2025-12-01\trefs/heads/client-x',
    '2025-12-01\trefs/heads/origin/client-y',
    '2026-01-09\trefs/heads/wip/fresh',
    '2025-01-01\trefs/heads/main',
    '2025-01-01\trefs/remotes/origin/staging',
    '2025-12-01\trefs/remotes/origin/wip/old',
    '2025-12-01\trefs/remotes/client-z/main',
  ].join('\n'),
  worktrees:
    'worktree /r\nbranch refs/heads/main\n\nworktree /r/.claude/worktrees/x\nbranch refs/heads/wip/old\nlocked\n\nworktree /r/.claude/worktrees/y\ndetached\n',
};
const read = (changes = {}, previous = null) => readDisk({ ...outputs, ...changes, today: '2026-01-10', previous });
const texts = (result) => result.items.map((item) => `${item.place}: ${item.title}`);

test('disk names what is large or unused, and how big', () => {
  const result = read();
  assert.equal(result.status, 'ok');
  assert.deepEqual(texts(result), [
    'folder ~/.npm: 2.0 GB',
    'docker images: 1 that no container uses, 3.0 GB',
    'docker build cache: 4.0 GB',
    'docker volume cablan-left: no container uses it, 2.0 GB',
    'docker volumes without a name: 2 that no container uses, 2.0 GB',
    'docker volumes of other projects: 1 that no container uses, size unknown',
    'branch wip/old: no commit since 2025-12-01, checked out in a worktree',
    'branch origin/wip/old: no commit since 2025-12-01',
    'branches not on origin: 3 with no commit for 14 days',
  ]);
  assert.equal(result.figures.freeBytes, 50 * GB);
  assert.equal(result.figures.worktrees, 2);
  assert.deepEqual(result.figures.notMeasured, []);
});

test("an active container's volume is marked as in use, a stopped one's as held", () => {
  assert.deepEqual(read().figures.volumes, {
    'cablan-db': { state: 'in use', bytes: 3 * GB },
    'cablan-paused': { state: 'in use', bytes: 'unknown' },
    'cablan-old': { state: 'held by a stopped container', bytes: 1 },
    'cablan-left': { state: 'unused', bytes: 2 * GB },
  });
});

test('disk never names a volume of another project, and advises nothing', () => {
  assert.doesNotMatch(JSON.stringify(read()), /private|delete|remove|prune|bbbb/);
});

test('disk names no branch that only this machine or another remote has', () => {
  const result = read();
  assert.doesNotMatch(JSON.stringify([result, read({ branches: { reason: 'no' } }, result)]), /client/);
});

test('disk names only the known folders and those in the repository, and adds up the others', () => {
  const elsewhere = 'worktree folders elsewhere';
  const folders = (one) =>
    [
      `${kb(2)}\trepo:.claude/worktrees`,
      `${one}\t/srv/client-x/wt`,
      `${kb(1)}\t~/client-y/wt`,
      `${kb(1)}\trepo:../client-z`,
    ].join('\n');
  const first = read({ folders: folders(kb(1)) });
  assert.deepEqual(texts(first).slice(0, 2), ['folder .claude/worktrees: 2.0 GB', `${elsewhere}: 3.0 GB`]);
  const next = read({ folders: folders('unmeasured') }, first);
  assert.deepEqual(
    next.figures.notMeasured.map((entry) => entry.what),
    [elsewhere],
  );
  assert.ok(texts(next).includes(`${elsewhere}: 3.0 GB (not measured this time)`));
  assert.ok(
    texts(read({ folders: { reason: 'no' } }, first)).includes(`${elsewhere}: 3.0 GB (not measured this time)`),
  );
  assert.doesNotMatch(JSON.stringify([first, next]), /client|srv/);
});

test('little free space is an item, whose ID does not depend on how little', () => {
  const [little, less] = [read({ free: df(9) }), read({ free: df(2) })];
  assert.equal(little.items[0].title, '9.0 GB free of 100.0 GB');
  assert.equal(little.items[0].id, less.items[0].id);
});

test('disk says what grew', () => {
  const next = read({ folders: `${kb(3.5)}\t~/.npm\n10\t~/.cache\n` }, read());
  assert.match(texts(next)[0], /3\.5 GB, 1\.5 GB more than last time/);
  assert.deepEqual(next.figures.grew, { 'folder ~/.npm': 1.5 * GB });
});

test('what could not be measured is named, and its old items are not gone', () => {
  const first = read();
  const next = read(
    {
      buildCache: { reason: 'too slow' },
      folders: 'unmeasured\t~/.npm\n10\t~/.cache\n',
      volumeSizes: { reason: 'too slow' },
    },
    first,
  );
  assert.deepEqual(
    next.figures.notMeasured.map((entry) => entry.what),
    ['folder ~/.npm', 'docker build cache', 'docker volume sizes'],
  );
  assert.deepEqual(next.items.map((item) => item.id).sort(), first.items.map((item) => item.id).sort());
  assert.ok(texts(next).includes('docker build cache: 4.0 GB (not measured this time)'));
  assert.ok(texts(next).includes('docker volume cablan-left: no container uses it, size unknown'));
});

test('a part missing twice keeps its item without repeating the remark, and its last size', () => {
  const gone = { buildCache: { reason: 'too slow' } };
  const third = read(gone, read(gone, read()));
  assert.ok(texts(third).includes('docker build cache: 4.0 GB (not measured this time)'));
  assert.equal(third.figures.sizes['docker build cache'], 4 * GB);
});

test('without the containers no volume is called unused', () => {
  const result = read({ containers: undefined });
  assert.ok(!texts(result).some((text) => text.startsWith('docker volume')));
  assert.equal(result.figures.volumes, undefined);
  assert.deepEqual(
    result.figures.notMeasured.map((entry) => entry.what),
    ['docker volume'],
  );
});

test('disk with nothing measured is not checked', () => {
  const nothing = Object.fromEntries(Object.keys(outputs).map((name) => [name, { reason: 'no' }]));
  assert.equal(read(nothing).status, 'not-checked');
});
