import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idsNamedIn, needsYou, titleAndText, unknownIds } from './report.mjs';

const reportWith = (content) => `# Report\n\n## Needs you\n\n${content}\n## Since last\n\n1. Not this.\n`;

test('each item under "Needs you" is Markdown without its number and indent', () => {
  const content = '1. **One.** First\n   line.\n\n   - a detail\n     - deeper\n10) Ten\nwrapped\n    - its detail\n';
  assert.deepEqual(needsYou(reportWith(content)), {
    items: ['**One.** First\nline.\n\n- a detail\n  - deeper', 'Ten\nwrapped\n- its detail'],
    strayLine: 0,
  });
});

test('"Needs you" may say that there is nothing, or be missing', () => {
  assert.deepEqual(needsYou(reportWith('Nothing.\n')), { items: [], strayLine: 0 });
  assert.equal(needsYou('# Report\n'), null);
});

test('the first line that belongs to no item is given by its number in the report', () => {
  assert.deepEqual(needsYou(reportWith('1. One\n\nA paragraph.\n- more\n')), { items: ['One'], strayLine: 7 });
});

test('known IDs are found in the order of the text, once each', () => {
  assert.deepEqual(idsNamedIn('`b-2`, then (a-1) and **b-2**.', ['a-1', 'b-2', 'c-3']), ['b-2', 'a-1']);
});

test('an ID counts only where no character of an ID touches it, except the full stop of a sentence', () => {
  const known = ['docs-a', 'docs-a-b', 'docs-a.md-1'];
  const cases = {
    'see docs-a-b': ['docs-a-b'],
    'see docs-a-c': [],
    'see docs-a.md-1.': ['docs-a.md-1'],
    'see docs-a.md': [],
    'see docs-a. Then': ['docs-a'],
    'see docs-a.\nThen': ['docs-a'],
    '(see docs-a.)': ['docs-a'],
    'see docs-a...': ['docs-a'],
    'see xdocs-a, my-docs-a, .docs-a and docs-a_': [],
  };
  for (const [text, ids] of Object.entries(cases)) assert.deepEqual(idsNamedIn(text, known), ids, text);
});

test('a word in backticks that looks like an ID but is none is unknown', () => {
  const facts = { checks: { ci: { status: 'ok', items: [] }, 'docs-due': { status: 'ok', items: [{ id: 'docs-due-x-1' }] }, disk: { status: 'not-checked' } } };
  const unknown = (text) => unknownIds([text], facts, [{ id: 'explored-row' }]);
  assert.deepEqual(unknown('`docs-due-x-1`, `explored-row` and `explored-row.`'), []);
  assert.deepEqual(unknown('`docs-typo`, `disk-typo`, `explored-ro` and `docs-typo` again'), ['docs-typo', 'disk-typo', 'explored-ro']);
  assert.deepEqual(unknown('`docs-due`, `code-quality`, `docs/ci.md`, `body-parser`, docs-typo, `make docs-x`'), []);
  assert.deepEqual(unknown('`ci-scoped.yml`, `disk-free.txt`'), [], 'a file is no ID');
  assert.deepEqual(unknown('`explored-row, docs-typo`'), ['docs-typo'], 'several in one pair');
  assert.deepEqual(unknownIds(['a lost ` here', '`docs-typo`'], facts, []), ['docs-typo'], 'each item on its own');
});

test('the title is the bold start, and a bracket of only IDs after it is dropped', () => {
  const cases = [
    ['**Two\nwords.** The `rest`.', 'Two words.', 'The `rest`.'],
    ['**The `a.ts` file is _big_** (`docs-a`,\n`docs-b`). Split it.', 'The a.ts file is big', 'Split it.'],
    ['**No stop**: in the API.', 'No stop', 'in the API.'],
    ['**Title** (`docs-a`, since May). More.', 'Title', '(`docs-a`, since May). More.'],
    ['**Title.**\n\n- a detail\n- another', 'Title.', '- a detail\n- another'],
    ['**Title** (`docs-a`)', 'Title', ''],
  ];
  for (const [item, title, text] of cases) {
    assert.deepEqual(titleAndText(item, ['docs-a', 'docs-b']), { title, text }, item);
  }
});

test('without a bold start the title is the first sentence', () => {
  const cases = [
    ['Update `a.ts` *now*. Then\n**rest**.', 'Update a.ts now.', 'Then\n**rest**.'],
    ['See [the list](x.md) of `my_own_*` files', 'See the list of my_own_* files', ''],
    ['No stop here\n- a detail. More', 'No stop here', '- a detail. More'],
    ['No stop here\n\nA paragraph.', 'No stop here', 'A paragraph.'],
  ];
  for (const [item, title, text] of cases) assert.deepEqual(titleAndText(item, []), { title, text }, item);
});
