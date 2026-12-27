// Rebuilds the table that compares the run records (design: docs/superpowers/specs/2026-12-27-run-records-design.md).
// Run from the repository root (`make run-index`). A record it can't read is said on stderr, not a failure.
//
//   node run-index.mjs
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderIndex } from './index.mjs';

const RUNS = 'docs/superpowers/runs';
const INDEX = 'README.md';

await mkdir(RUNS, { recursive: true });
const names = (await readdir(RUNS, { withFileTypes: true }))
  .filter((file) => file.isFile() && file.name.endsWith('.md') && file.name !== INDEX)
  .map((file) => file.name);
const files = await Promise.all(names.map(async (name) => ({ name, text: await readFile(join(RUNS, name), 'utf8') })));

const { text, warnings } = renderIndex(files);
await writeFile(join(RUNS, INDEX), text);
for (const warning of warnings) console.error(`run-index: warning: ${warning}`);
console.log(join(RUNS, INDEX));
