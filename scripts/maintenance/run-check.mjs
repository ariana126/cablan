// Checks the files of a maintenance round before they land. Run from the repository root by
// `make maintenance-check`, which leaves git's lists of files and patches in .tmp/maintenance/.
// Exits with 1 and names every problem, or prints one line.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkRound } from './check.mjs';
import { newestRound } from './round.mjs';
import { FACTS, FINDINGS, FOLDER, namesIn, REPORTS, textIfAny } from './round-files.mjs';

const outputOfGit = (name) => readFileSync(join('.tmp/maintenance', name), 'utf8');
const listOf = (name) => [...new Set(outputOfGit(name).split('\0').filter(Boolean))].sort();

const changedFiles = listOf('changed-files');
const reports = namesIn(REPORTS, '.md');
const round = newestRound(reports);
const texts = changedFiles
  .filter((path) => path.startsWith(FOLDER))
  .map((path) => [path, textIfAny(path)])
  // A deleted file has none.
  .filter(([, text]) => text !== undefined);

const problems = checkRound({
  changedFiles,
  staged: listOf('staged-files'),
  unstaged: listOf('unstaged-files'),
  committed: listOf('committed-files'),
  log: outputOfGit('committed-patches'),
  commits: outputOfGit('commits'),
  reports,
  report: round ? { round, text: readFileSync(join(REPORTS, `${round}.md`), 'utf8') } : null,
  facts: textIfAny(join(FACTS, `${round}.json`)),
  findings: textIfAny(FINDINGS),
  findingsBefore: outputOfGit('findings-before'),
  texts: Object.fromEntries(texts),
});
if (problems.length) {
  console.error(`maintenance-check: ${problems.length} to fix before the round can land`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exitCode = 1;
} else console.log(`maintenance-check: the round ${round} can land`);
