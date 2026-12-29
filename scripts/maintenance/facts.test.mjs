import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carryForward, compareRounds, itemId, roundName } from './facts.mjs';

const item = (id, check = 'security') => ({ id, check, title: `title ${id}`, place: `${id}.ts` });
const ok = (...items) => ({ status: 'ok', items, figures: {} });
const failed = (reason = 'the tool crashed') => ({ status: 'not-checked', reason });
const facts = (checks, round = '2027-01-02') => ({ schema: 1, round, date: round, checks });
const ids = (items) => items.map((each) => each.id);

test('an item keeps its ID and differs by check, place and rule', () => {
  const id = itemId('security', 'backend/src/a.ts', 'eval');
  assert.equal(itemId('security', 'backend/src/a.ts', 'eval'), id);
  const others = [
    itemId('quality', 'backend/src/a.ts', 'eval'),
    itemId('security', 'frontend/src/a.ts', 'eval'),
    itemId('security', 'backend/src/a.ts', 'exec'),
  ];
  assert.equal(new Set([id, ...others]).size, 4);
});

test('an ID names its check and file, and is safe in a table and a commit message', () => {
  assert.match(itemId('security', 'backend/src/a.ts', 'eval'), /^security-a\.ts-[0-9a-f]{8}$/);
  assert.match(
    itemId('code-quality', 'docs/My File | (copy).md', 'large file'),
    /^code-quality-my-file-copy-\.md-[0-9a-f]{8}$/,
  );
  assert.match(itemId('docs', 'docs/گزارش café.md', 'x'), /^docs-caf-\.md-[0-9a-f]{8}$/);
  assert.match(itemId('docs', 'docs/گزارش', 'x'), /^docs-[0-9a-f]{8}$/);
  assert.ok(itemId('security', `${'long'.repeat(30)}.ts`, 'eval').length <= 50);
});

test('items are split into new, gone and open by ID', () => {
  const previous = facts({ security: ok(item('a'), item('b')) });
  const current = facts({ security: ok({ ...item('b'), title: 'reworded' }, item('c')) });
  const result = compareRounds(previous, current, []);
  assert.equal(result.baseline, false);
  assert.deepEqual(ids(result.new), ['c']);
  assert.deepEqual(ids(result.gone), ['a']);
  assert.deepEqual(result.open, [{ ...item('b'), title: 'reworded' }]);
  assert.deepEqual(result.notChecked, []);
  assert.deepEqual(result.baselines, []);
});

test('a dismissed ID is in none of the lists', () => {
  const previous = facts({ security: ok(item('gone'), item('open')), disk: ok(item('old', 'disk')) });
  const current = facts({ security: ok(item('open'), item('new')), disk: failed() });
  const result = compareRounds(previous, current, ['gone', 'open', 'new', 'old']);
  assert.deepEqual([result.new, result.gone, result.open, result.notChecked], [[], [], [], []]);
});

test('a check that is not checked puts its old items only in notChecked', () => {
  const previous = facts({ security: ok(item('a')) });
  const result = compareRounds(previous, facts({ security: failed() }), []);
  assert.deepEqual(ids(result.notChecked), ['a']);
  assert.deepEqual([result.new, result.gone, result.open], [[], [], []]);
});

test('the first round is a baseline with nothing new', () => {
  const result = compareRounds(null, facts({ security: ok(item('a')), disk: failed() }), []);
  assert.equal(result.baseline, true);
  assert.deepEqual([result.new, result.gone, result.open, result.notChecked], [[], [], [], []]);
  assert.deepEqual(result.baselines, ['security']);
});

test('a check never ok before is a baseline and adds nothing to new', () => {
  const previous = facts({ security: ok(), disk: failed() });
  const current = facts({ security: ok(item('a')), disk: ok(item('d', 'disk')), docs: ok(item('e', 'docs')) });
  const result = compareRounds(previous, current, []);
  assert.equal(result.baseline, false);
  assert.deepEqual(ids(result.new), ['a']);
  assert.deepEqual(result.baselines, ['disk', 'docs']);
});

test('failed rounds keep the last good items for the next good one', () => {
  const first = facts({ security: ok(item('a'), item('b')) });
  const second = carryForward(first, facts({ security: failed('no network') }));
  const third = carryForward(second, facts({ security: failed() }));
  assert.deepEqual(second.checks.security, {
    status: 'not-checked',
    reason: 'no network',
    lastItems: [item('a'), item('b')],
  });
  assert.deepEqual(ids(third.checks.security.lastItems), ['a', 'b']);

  const result = compareRounds(third, facts({ security: ok(item('b'), item('c')) }), []);
  assert.deepEqual(ids(result.new), ['c']);
  assert.deepEqual(ids(result.gone), ['a']);
  assert.deepEqual(ids(result.open), ['b']);
  assert.deepEqual(result.baselines, []);
});

test('a last good round with no items is not a baseline', () => {
  const second = carryForward(facts({ security: ok() }), facts({ security: failed() }));
  const result = compareRounds(second, facts({ security: ok(item('a')) }), []);
  assert.deepEqual(ids(result.new), ['a']);
  assert.deepEqual(result.baselines, []);
});

test('carrying forward adds nothing without a good round, and changes neither input', () => {
  const current = facts({ security: failed() });
  assert.deepEqual(carryForward(null, current), current);
  assert.deepEqual(carryForward(facts({ security: failed() }), current), current);
  carryForward(facts({ security: ok(item('a')) }), current);
  assert.deepEqual(current.checks.security, failed());
});

test('a later round on the same day gets the next free number', () => {
  assert.equal(roundName('2027-01-02', ['2026-12-26']), '2027-01-02');
  assert.equal(roundName('2027-01-02', ['2027-01-02']), '2027-01-02-2');
  assert.equal(roundName('2027-01-02', ['2027-01-02', '2027-01-02-2']), '2027-01-02-3');
});
