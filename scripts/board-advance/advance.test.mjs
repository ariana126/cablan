import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseMoves, issueNumbers, resolveOption, splitHistory } from './advance.mjs';

test('every #n in the messages is an issue number, whatever surrounds it', () => {
  assert.deepEqual(issueNumbers('Refs #152\nfix #15, (#3). ariana126/cablan#9\n#7'), new Set([152, 15, 3, 9, 7]));
});

test('#15 is issue 15, never issue 1', () => {
  assert.equal(issueNumbers('#15').has(1), false);
});

test('messages without a reference name no issue', () => {
  assert.equal(issueNumbers('no refs').size, 0);
});

test('#12 run into a word is not a reference', () => {
  assert.equal(issueNumbers('a#12b').size, 0);
});

const item = (id, status, number, repo = 'ariana126/cablan') => ({ id, status, number, repo });
const ids = (items) => items.map((i) => i.id);

test('only this repository\'s issues in the from column, named by a commit, move', () => {
  const items = [
    item('a', 'Staging Freeze', 152),
    item('b', 'Staging Freeze', 160),
    item('c', 'Done', 152),
    item('d', 'Staging Freeze', 152, 'other/repo'),
    item('e', 'Staging Freeze', null, null),
    item('f', 'Staging', 152),
  ];
  const { move, unmatched } = chooseMoves(items, { from: 'Staging Freeze', repo: 'ariana126/cablan', issues: new Set([152]) });
  assert.deepEqual(ids(move), ['a']);
  assert.deepEqual(ids(unmatched), ['b']);
});

test('a card already moved is not chosen again', () => {
  const { move } = chooseMoves([item('f', 'Staging', 152)], { from: 'Staging Freeze', repo: 'ariana126/cablan', issues: new Set([152]) });
  assert.deepEqual(move, []);
});

test('a column resolves to its option id', () => {
  assert.equal(resolveOption([{ id: 'x', name: 'Staging' }], 'Staging'), 'x');
});

test('a column the board lacks is refused by name', () => {
  assert.throws(() => resolveOption([{ id: 'x', name: 'Staging' }], 'Staging Freeze'), /No Status column named "Staging Freeze"/);
});

test('a card whose issue has newer commits not yet deployed waits', () => {
  const items = [item('a', 'Staging Freeze', 143), item('b', 'Staging Freeze', 152)];
  const { move, unmatched, waiting } = chooseMoves(items, {
    from: 'Staging Freeze',
    repo: 'ariana126/cablan',
    issues: new Set([143, 152]),
    pending: new Set([143]),
  });
  assert.deepEqual(ids(move), ['b']);
  assert.deepEqual(ids(waiting), ['a']);
  assert.deepEqual(unmatched, []);
});

test('the deployed history and the commits not yet deployed come in one input, split by a NUL', () => {
  assert.deepEqual(splitHistory('Refs #143\n\n\0fix #160\n'), { deployed: 'Refs #143\n\n', pending: 'fix #160\n' });
  assert.deepEqual(splitHistory('Refs #143\n'), { deployed: 'Refs #143\n', pending: '' });
});
