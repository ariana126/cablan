// Creates or refreshes a feature's run record (design: docs/superpowers/specs/2026-12-27-run-records-design.md).
// Run from the repository root, with the CI runs on stdin (`make run-record` feeds it `gh run list`,
// one line per branch). A figure it can't read is 'unknown' and said on stderr; only wrong arguments fail.
//
//   node run-record.mjs --plan <path> --branch <name>… --transcripts <dir> --project-prefix <name>
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { parseCiRuns } from './ci-runs.mjs';
import { findSpec, parseRecord, refreshRecord, renderRecord } from './record.mjs';
import { readFigures } from './transcripts.mjs';

const PLANS = 'docs/superpowers/plans';
const SPECS = 'docs/superpowers/specs';
const RUNS = 'docs/superpowers/runs';
const USAGE = 'usage: run-record.mjs --plan <plan file> --branch <name>… --transcripts <dir> --project-prefix <name>';

const warn = (message) => console.error(`run-record: warning: ${message}`);

async function isPlan(path) {
  if (resolve(dirname(path)) !== resolve(PLANS) || !path.endsWith('.md')) return false;
  return (await stat(path).catch(() => null))?.isFile() ?? false;
}

/**
 * A project prefix starts with '-' (it is an absolute path with '-' for '/'), which parseArgs takes
 * for another option unless it is written `--project-prefix=<name>`.
 */
function joinPrefix(argv) {
  const at = argv.indexOf('--project-prefix');
  return at === -1 ? argv : argv.toSpliced(at, 2, `--project-prefix=${argv[at + 1]}`);
}

async function readArguments() {
  const { values } = parseArgs({
    args: joinPrefix(process.argv.slice(2)),
    options: {
      plan: { type: 'string' },
      branch: { type: 'string', multiple: true },
      transcripts: { type: 'string' },
      'project-prefix': { type: 'string' },
    },
  });
  if (!values.plan || !values.branch) throw new Error('--plan and --branch are required');
  if (!(await isPlan(values.plan))) throw new Error(`no plan ${values.plan} in ${PLANS}/`);
  return values;
}

/** The file's text, or null when there is no such file. */
async function textOf(path) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function main(args) {
  const name = basename(args.plan, '.md');
  const path = join(RUNS, `${name}.md`);

  let previous = null;
  try {
    const text = await textOf(path);
    if (text !== null) previous = parseRecord(text);
  } catch (error) {
    warn(`${path} is left as it is: ${error.message}`);
    return;
  }

  const spec = findSpec(await readFile(args.plan, 'utf8'), name, await readdir(SPECS).catch(() => []));
  const { warnings: transcriptWarnings, ...figures } = await readFigures({
    transcriptsDir: args.transcripts,
    projectPrefix: args['project-prefix'],
    branches: args.branch,
  });
  const { ci, warnings: ciWarnings } = parseCiRuns(readFileSync(0, 'utf8'));
  const ledger = await textOf(join('.superpowers/sdd', name, 'progress.md')).catch((error) => {
    warn(`couldn't read the ledger: ${error.message}`);
    return null;
  });

  const { record, warnings } = refreshRecord(previous, {
    feature: name.replace(/^\d{4}-\d{2}-\d{2}-/, ''),
    spec: spec === 'none' ? spec : `${SPECS}/${spec}`,
    plan: `${PLANS}/${name}.md`,
    branches: args.branch,
    ...figures,
    ci,
    ledger,
  });

  await mkdir(RUNS, { recursive: true });
  await writeFile(path, renderRecord(record));
  for (const warning of [...transcriptWarnings, ...ciWarnings, ...warnings]) warn(warning);
  console.log(path);
}

let args;
try {
  args = await readArguments();
} catch (error) {
  console.error(`run-record: ${error.message}\n${USAGE}`);
  process.exit(2);
}
await main(args);
