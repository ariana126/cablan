// Fails when any step in the specs has no definition, or more than one, or a feature does not
// parse. A plain `cucumber-js --dry-run` exits 0 on all of these, so it cannot be the check.
// Usage: node scripts/check-steps.mjs (from acceptance-tests/, or anywhere: it finds its own root)
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const collectStepLines = (node, lines = new Map()) => {
  if (Array.isArray(node)) {
    node.forEach((child) => collectStepLines(child, lines));
  } else if (node && typeof node === 'object') {
    if (node.id !== undefined && node.location?.line !== undefined) {
      lines.set(node.id, node.location.line);
    }
    Object.values(node).forEach((child) => collectStepLines(child, lines));
  }
  return lines;
};

export const findProblems = (envelopes) => {
  const lineOfNode = new Map();
  const pickles = new Map();
  const problems = [];
  for (const envelope of envelopes) {
    if (envelope.gherkinDocument) {
      collectStepLines(envelope.gherkinDocument, lineOfNode);
    } else if (envelope.pickle) {
      pickles.set(envelope.pickle.id, envelope.pickle);
    } else if (envelope.parseError) {
      const { source, message } = envelope.parseError;
      problems.push(`${source.uri}:${source.location?.line ?? 0} parse error: ${message}`);
    }
  }
  for (const { testCase } of envelopes) {
    if (!testCase) continue;
    const pickle = pickles.get(testCase.pickleId);
    for (const testStep of testCase.testSteps) {
      if (testStep.hookId || !testStep.pickleStepId) continue;
      const count = (testStep.stepDefinitionIds ?? []).length;
      if (count === 1) continue;
      const step = pickle.steps.find((s) => s.id === testStep.pickleStepId);
      const line = lineOfNode.get(step.astNodeIds[0]) ?? 0;
      const kind = count === 0 ? 'undefined' : 'ambiguous';
      problems.push(`${pickle.uri}:${line} ${kind}: ${step.text}`);
    }
  }
  return [...new Set(problems)];
};

const main = () => {
  const root = resolve(fileURLToPath(import.meta.url), '..', '..');
  const dir = mkdtempSync(join(tmpdir(), 'check-steps-'));
  const out = join(dir, 'messages.ndjson');
  try {
    const result = spawnSync(
      'npx',
      ['cucumber-js', '--dry-run', '--tags', 'not @wip', '--format', `message:${out}`],
      { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] },
    );
    const envelopes = readFileSync(out, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    const problems = findProblems(envelopes);
    problems.forEach((problem) => console.error(problem));
    if (problems.length > 0) return 1;
    if (result.status !== 0) {
      console.error(`cucumber-js exited with ${result.status}`);
      return 1;
    }
    if (!envelopes.some((envelope) => envelope.testCase)) {
      console.error('No scenario was read: nothing was checked.');
      return 1;
    }
    return 0;
  } catch (error) {
    console.error(`check-steps failed: ${error.message}`);
    return 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
