// Prints the open maintenance findings as JSON for `make maintenance-findings`, or dismisses one in findings.md for
// dismiss.sh. Run from the repository root:
//
//   node run-findings.mjs
//   ID=<id> node run-findings.mjs --dismiss    writes nothing when it is dismissed already
//
// Whatever can't be read stops it with exit 1 and the reason, so that nobody takes a part for the whole.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseFindings, renderFindings } from './findings.mjs';
import { dismissFinding, listFindings } from './list.mjs';
import { parseFacts, roundsInOrder } from './round.mjs';
import { FACTS, FINDINGS, namesIn, REPORTS, textIfAny } from './round-files.mjs';

function readFacts(round) {
  const path = join(FACTS, `${round}.json`);
  try {
    return parseFacts(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`${path}: ${error.message}`);
  }
}

function readAll() {
  const reports = roundsInOrder(namesIn(REPORTS, '.md')).map((round) => ({
    round,
    text: readFileSync(join(REPORTS, `${round}.md`), 'utf8'),
  }));
  const findings = textIfAny(FINDINGS);
  if (reports.length && findings === undefined) throw new Error(`there are reports, but no ${FINDINGS}`);
  return {
    reports,
    facts: reports.length ? readFacts(reports.at(-1).round) : null,
    findings: parseFindings(findings ?? ''),
  };
}

try {
  if (process.argv.includes('--dismiss')) {
    const findings = dismissFinding(process.env.ID, readAll());
    if (findings) writeFileSync(FINDINGS, renderFindings(findings));
  } else console.log(JSON.stringify(listFindings(readAll()), null, 2));
} catch (error) {
  console.error(`maintenance findings: ${error.message}`);
  process.exitCode = 1;
}
