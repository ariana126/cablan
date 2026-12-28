import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { outputOf } from './round-files.mjs';

test("a tool's output is its text, the reason it failed, or nothing", (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'maintenance-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const write = (name, text) => writeFileSync(join(folder, name), text);
  write('good.json', '{}');
  write('both.json', '{}');
  write('both.error', 'no network\n');
  write('silent.error', '');
  assert.equal(outputOf(folder, 'good.json'), '{}');
  assert.deepEqual(outputOf(folder, 'both.json'), { reason: 'no network' });
  assert.match(outputOf(folder, 'silent.json').reason, /no reason/);
  assert.equal(outputOf(folder, 'absent.json'), undefined);
});
