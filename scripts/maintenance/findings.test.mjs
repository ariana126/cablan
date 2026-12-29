import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFindings, renderFindings } from './findings.mjs';

const finding = (extra = {}) => ({
  id: 'security-a.ts-0a1b2c3d',
  check: 'security',
  title: 'The export is not bounded',
  place: 'backend/src/a.ts',
  firstReport: '2027-01-02',
  status: 'open',
  ...extra,
});
const rowOf = (extra) => renderFindings([finding(extra)]);

test('findings survive rendering and parsing unchanged', () => {
  const findings = [
    finding(),
    finding({ id: 'b', title: 'a | b, \\| and a trailing \\', place: 'x|y', status: 'gone' }),
    finding({ id: 'c', title: 'مالی', place: '', status: 'dismissed' }),
  ];
  const text = renderFindings(findings);
  assert.deepEqual(parseFindings(text), findings);
  assert.equal(renderFindings(parseFindings(text)), text);
});

test('no findings, and no file text, are no rows', () => {
  assert.deepEqual(parseFindings(renderFindings([])), []);
  assert.deepEqual(parseFindings(''), []);
});

test('a line break in a title stays in its row', () => {
  assert.equal(parseFindings(rowOf({ title: 'one\n two' }))[0].title, 'one two');
});

test('a table padded and restatused by hand is read', () => {
  const text = rowOf()
    .replace('| --- |', '| :--------- |')
    .replace('| open |', '|   Dismissed    |');
  assert.deepEqual(parseFindings(text), [finding({ status: 'dismissed' })]);
});

test('a file that would lose a row is refused', () => {
  const text = rowOf();
  const row = text.trimEnd().split('\n').at(-1);
  const broken = {
    'an unescaped pipe': text.replace('not bounded', 'not | bounded'),
    'a missing cell': text.replace(' backend/src/a.ts |', ''),
    'a row without its first pipe': `${text}${row.slice(2)}\n`,
    'a row without its last pipe': `${text}${row.slice(0, -2)}\n`,
    'a note under the table': `${text}\nCheck this again.\n`,
    'a note above the table': text.replace('| ID |', 'Check this again.\n\n| ID |'),
    'a lost header': text.replace(/^\| ID .*\n/m, ''),
    'no table at all': '# Findings\n',
    'an unknown status': text.replace('| open |', '| later |'),
    'an empty ID': text.replace('| security-a.ts-0a1b2c3d |', '|  |'),
    'an ID with a space': text.replace('| security-a.ts-0a1b2c3d |', '| a b |'),
    'an ID that starts with a dash': text.replace('| security-a.ts-0a1b2c3d |', '| -a |'),
    'an ID with a letter outside ASCII': text.replace('| security-a.ts-0a1b2c3d |', '| é |'),
    'the same ID twice': `${text}${row}\n`,
  };
  for (const [name, content] of Object.entries(broken)) {
    assert.throws(() => parseFindings(content), /findings\.md/, name);
  }
});
