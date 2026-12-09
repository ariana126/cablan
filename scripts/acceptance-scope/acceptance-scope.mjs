// Prints the acceptance areas a change must run. Reads the changed files, one per line, on stdin
// (`make acceptance-scope` feeds it `git diff`).
//
//   node acceptance-scope.mjs                  floor and the files behind each area
//   node acceptance-scope.mjs --json           the same, as JSON
//   node acceptance-scope.mjs --check "a b"    exit 1 unless the selection covers the floor
//                                              ("all" for the full suite, "" for none)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkSelection, loadMap, selectFloor } from './select.mjs';

const map = loadMap(join(fileURLToPath(new URL('.', import.meta.url)), 'areas.json'));
const files = [...new Set(readFileSync(0, 'utf8').split('\n').map((line) => line.trim()).filter(Boolean))];
const { floor, reasons } = selectFloor(files, map);
const args = process.argv.slice(2);

if (args[0] === '--json') {
  console.log(JSON.stringify({ floor, reasons }));
  process.exit(0);
}

console.log(`floor: ${floor === 'all' ? 'all' : floor.join(' ') || '(none)'}`);
for (const [area, causes] of Object.entries(reasons)) console.log(`  ${area}: ${causes.join(', ')}`);

if (args[0] === '--check') {
  const raw = (args[1] ?? '').trim();
  const selected = raw === 'all' ? 'all' : raw.split(/\s+/).filter(Boolean);
  const { ok, missing, unknown } = checkSelection(floor, selected, map);
  console.log(`selected: ${raw || '(none)'}`);
  if (missing.length) console.log(`missing: ${missing.join(' ')}`);
  if (unknown.length) console.log(`unknown: ${unknown.join(' ')}`);
  console.log(ok ? 'selection covers the floor' : 'selection does not cover the floor');
  process.exit(ok ? 0 : 1);
}
