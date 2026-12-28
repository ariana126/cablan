import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLessons } from './lessons.mjs';

const record = (name, lessons, notes = 'None') => ({
  name,
  text: `---\nschema: 1\n---\n\n# Run: ${name}\n\n## Lessons\n\n${lessons}\n\n## Notes from the tasks\n\n${notes}\n\n## Ledger\n<!-- ledger -->\n\nWhat to change:\n\n1. Not a lesson. It is still open.\n`,
});
const three = record(
  'a',
  'It went well.\n\nWhat to change:\n\n1. First thing,\n   on two lines.\n2. Second thing.\n3. Third thing.',
);
const two = record('b', 'What to change:\n1. Fourth thing.\n2. Fifth thing.\n\nAn afterthought.');

test('lessons are the numbered items under "What to change", with their lines joined', () => {
  const { status, items, figures } = readLessons([three, two]);
  assert.equal(status, 'ok');
  assert.deepEqual(
    items.map((item) => [item.place, item.title]),
    [
      ['a', 'First thing, on two lines.'],
      ['a', 'Second thing.'],
      ['a', 'Third thing.'],
      ['b', 'Fourth thing.'],
      ['b', 'Fifth thing.'],
    ],
  );
  assert.equal(figures.records, 2);
  assert.equal(figures.lessons, 5);
  assert.deepEqual(figures.unreadable, []);
});

test('a lesson keeps its ID when it is wrapped or numbered differently', () => {
  const moved = record('a', 'What to change:\n\n1. Second\n   thing.');
  assert.equal(readLessons([moved]).items[0].id, readLessons([three]).items[1].id);
});

test('a record without the heading, without items under it or without sections is named', () => {
  const { status, items, figures } = readLessons([
    two,
    record('no-heading', '1. Something'),
    record('no-items', 'What to change:\n\nThe plan.'),
    { name: 'broken', text: '# Run' },
  ]);
  assert.equal(status, 'ok');
  assert.equal(items.length, 2);
  assert.deepEqual(
    figures.unreadable.map((entry) => entry.record),
    ['no-heading', 'no-items', 'broken'],
  );
});

test('a record that says there is nothing to change is read', () => {
  assert.deepEqual(readLessons([record('a', 'What to change: None.')]).figures.unreadable, []);
});

test('an open manual check is found by its wording in the lessons and notes, and marked as a hint', () => {
  const notes =
    '- The printed page: never\n  compared.\n- Task 6, the check on staging, is open.\n- Text is never dropped.';
  const { items, figures } = readLessons([
    record('a', 'Columns are untested.\n\nWhat to change:\n\n1. A thing.', notes),
  ]);
  assert.deepEqual(
    items.slice(1).map((item) => item.title),
    [
      'maybe an open check: Columns are untested.',
      'maybe an open check: The printed page: never compared.',
      'maybe an open check: Task 6, the check on staging, is open.',
    ],
  );
  assert.equal(figures.openChecks, 3);
  assert.match(figures.openChecksNote, /hint/);
});

test('numbered items of a later part are not lessons', () => {
  for (const next of ['What went well:', '### Later', '**Later**']) {
    const text = `What to change:\n\n1. A thing.\n\n${next}\n\n1. Not a lesson.`;
    const titles = readLessons([record('a', text)]).items.map((item) => item.title);
    assert.deepEqual(titles, ['A thing.'], next);
  }
});

test('what is indented under a lesson belongs to it', () => {
  const text = 'What to change:\n\n1. Two files:\n   - one,\n     long;\n\n   - two.\n   1. Deep.\n2. Another.';
  assert.deepEqual(
    readLessons([record('a', text)]).items.map((item) => item.title),
    ['Two files: - one, long; - two. 1. Deep.', 'Another.'],
  );
});

test('a record whose lessons say None is read, with no lessons', () => {
  const { status, items, figures } = readLessons([record('a', 'None'), record('b', 'None.')]);
  assert.equal(status, 'ok');
  assert.deepEqual([items.length, figures.lessons, figures.unreadable.length], [0, 0, 0]);
  const talk = record('c', 'None of the reviews caught it.\n\n1. A thing.');
  assert.deepEqual(
    readLessons([two, talk]).figures.unreadable.map((entry) => entry.record),
    ['c'],
  );
});

test('no records at all is not checked', () => {
  assert.equal(readLessons([]).status, 'not-checked');
  assert.equal(readLessons([{ name: 'a', text: '' }]).status, 'not-checked');
});
