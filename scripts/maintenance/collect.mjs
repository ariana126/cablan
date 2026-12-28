// Writes the facts of a maintenance round and prints how they compare with the round before (design:
// docs/superpowers/specs/2026-12-28-maintenance-report-design.md). Run from the repository root by
// `make maintenance-facts`, which runs run-host.sh and run-tools.sh in between:
//
//   node collect.mjs --start                 prints the first day of the period, and writes nothing
//   node collect.mjs --project-prefix <name> --transcripts <dir>
//
// Both stop with exit 1, before anything is written, when findings.md or the last facts can't be read: going on
// would lose what the owner dismissed, or report every old item as a baseline.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { textOf } from './check-result.mjs';
import { parseCi } from './ci.mjs';
import { readDisk } from './disk.mjs';
import { carryForward, compareRounds, roundName } from './facts.mjs';
import { parseFindings } from './findings.mjs';
import { readLessons } from './lessons.mjs';
import { readRepo } from './repo.mjs';
import { docsCheckedBy, gatherChecks, newestRound, parseFacts, periodStart, summary } from './round.mjs';
import { FACTS, FINDINGS, namesIn, outputOf, REPORTS, textIfAny } from './round-files.mjs';
import { readSessions } from './sessions.mjs';
import { parseAudit, parseJscpd, parseKnip, parseSemgrep } from './tools.mjs';

const OUT = '.tmp/maintenance';
const RUNS = 'docs/superpowers/runs';
const PROJECTS = ['backend', 'frontend', 'acceptance-tests'];

/** The reader of a single check. */
const reader = (name, read) => ({ names: [name], read: async () => ({ [name]: await read() }) });
/** The reader of a tool's check. */
const tool = (name, file, parse) => reader(name, () => parse(textOf(outputOf(OUT, file), 'the tool')));

function readers({ today, since, previous, transcriptsDir, projectPrefix }) {
  return [
    ...PROJECTS.map((project) =>
      tool(`security-audit-${project}`, `audit-${project}.json`, (text) => parseAudit(project, text)),
    ),
    tool('security-code', 'semgrep.json', parseSemgrep),
    ...PROJECTS.map((project) =>
      tool(`dead-code-${project}`, `knip-${project}.json`, (text) => parseKnip(project, text)),
    ),
    tool('duplication', 'jscpd.json', parseJscpd),
    reader('sessions', () => readSessions({ transcriptsDir, projectPrefix, since })),
    reader('ci', () => parseCi(outputOf(OUT, 'ci.json'), since)),
    reader('lessons', () =>
      readLessons(
        readdirSync(RUNS)
          .filter((name) => name.endsWith('.md') && name !== 'README.md')
          .sort()
          .map((name) => ({ name, text: readFileSync(join(RUNS, name), 'utf8') })),
      ),
    ),
    {
      names: ['file-size', 'switched-off', 'claude-md', 'docs-due'],
      read: () =>
        readRepo({
          root: '.',
          files: outputOf(OUT, 'git-files.txt'),
          changed: outputOf(OUT, 'git-changed.txt'),
          previous,
        }),
    },
    reader('disk', () =>
      readDisk({
        today,
        previous: previous?.checks.disk ?? null,
        free: outputOf(OUT, 'disk-free.txt'),
        folders: outputOf(OUT, 'disk-folders.txt'),
        images: outputOf(OUT, 'docker-images.json'),
        containers: outputOf(OUT, 'docker-containers.json'),
        buildCache: outputOf(OUT, 'docker-build-cache.json'),
        volumes: outputOf(OUT, 'docker-volumes.txt'),
        volumeSizes: outputOf(OUT, 'docker-volume-sizes.json'),
        branches: outputOf(OUT, 'git-branches.txt'),
        worktrees: outputOf(OUT, 'git-worktrees.txt'),
      }),
    ),
  ];
}

function readPrevious() {
  const round = newestRound(namesIn(FACTS, '.json'));
  if (!round) return null;
  const path = join(FACTS, `${round}.json`);
  try {
    return parseFacts(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`${path}: ${error.message}`);
  }
}

async function main(args) {
  const dismissedIds = parseFindings(textIfAny(FINDINGS) ?? '')
    .filter((finding) => finding.status === 'dismissed')
    .map((finding) => finding.id);
  const previous = readPrevious();
  // In UTC, like the period's start in the readers, so that no hour falls between two rounds.
  const today = new Date().toISOString().slice(0, 10);
  const since = periodStart(previous, today);
  if (args.includes('--start')) {
    console.log(since);
    return;
  }

  const valueOf = (option) => args[args.indexOf(option) + 1];
  const errors = [];
  const checks = await gatherChecks(
    readers({
      today,
      since,
      previous,
      transcriptsDir: valueOf('--transcripts'),
      projectPrefix: valueOf('--project-prefix'),
    }),
    (error) => errors.push(error.stack),
  );
  // Like every .log there, not safe to publish.
  writeFileSync(join(OUT, 'collect.log'), errors.join('\n\n'));

  const round = roundName(today, [...namesIn(FACTS, '.json'), ...namesIn(REPORTS, '.md')]);
  const docsChecked = docsCheckedBy(round, checks['docs-due'], previous);
  const facts = carryForward(previous, { schema: 1, round, date: today, since, checks, docsChecked });
  const path = join(FACTS, `${round}.json`);
  const comparison = compareRounds(previous, facts, dismissedIds);
  const text = summary({ path, previous, facts, comparison, dismissedIds });
  // Last, so that whatever fails before it leaves no facts that a later round would compare with.
  mkdirSync(FACTS, { recursive: true });
  writeFileSync(path, `${JSON.stringify(facts, null, 2)}\n`, { flag: 'wx' });
  console.log(text);
}

main(process.argv.slice(2)).catch((error) => {
  console.error(`maintenance-facts: no facts were written. ${error.message}`);
  process.exitCode = 1;
});
