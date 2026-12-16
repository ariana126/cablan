import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findProblems } from './check-steps.mjs';

// The envelopes Cucumber emits for one scenario with one step on line 4.
const run = (testStep) => [
  {
    gherkinDocument: {
      uri: 'specs/a.feature',
      feature: {
        children: [
          {
            scenario: {
              steps: [{ id: 'ast-step', location: { line: 4 }, text: 'the step' }],
            },
          },
        ],
      },
    },
  },
  {
    pickle: {
      id: 'p1',
      uri: 'specs/a.feature',
      steps: [{ id: 'ps1', text: 'the step', astNodeIds: ['ast-step'] }],
    },
  },
  {
    testCase: {
      pickleId: 'p1',
      testSteps: [{ id: 't1', pickleStepId: 'ps1', ...testStep }],
    },
  },
];

test('a step with no definition is undefined', () =>
  assert.deepEqual(findProblems(run({ stepDefinitionIds: [] })), [
    'specs/a.feature:4 undefined: the step',
  ]));
test('a step with two definitions is ambiguous', () =>
  assert.deepEqual(findProblems(run({ stepDefinitionIds: ['1', '2'] })), [
    'specs/a.feature:4 ambiguous: the step',
  ]));
test('one definition is clean', () =>
  assert.deepEqual(findProblems(run({ stepDefinitionIds: ['1'] })), []));
test('hook steps are ignored', () =>
  assert.deepEqual(findProblems(run({ hookId: 'h' })), []));
test('a parse error is reported', () =>
  assert.deepEqual(
    findProblems([
      {
        parseError: {
          source: { uri: 'specs/a.feature', location: { line: 2 } },
          message: 'bad',
        },
      },
    ]),
    ['specs/a.feature:2 parse error: bad'],
  ));
