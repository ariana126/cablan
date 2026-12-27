// A feature's CI runs from `gh run list` output (design: docs/superpowers/specs/2026-12-27-run-records-design.md).
// Pure: the caller runs `gh` on the host, so no token enters the container.

const WORKFLOWS = ['CI', 'CI (scoped)'];

function minutes({ status, startedAt, updatedAt }) {
  const took = Math.round((Date.parse(updatedAt) - Date.parse(startedAt)) / 60_000);
  return status === 'completed' && Number.isFinite(took) ? took : 'unknown';
}

/**
 * `text` holds one line per branch: the JSON array of `gh run list --json
 * databaseId,workflowName,conclusion,status,createdAt,startedAt,updatedAt`, or `unavailable`.
 * A list with a branch missing would read as fewer CI rounds, so one unread line makes it all unknown.
 */
export function parseCiRuns(text) {
  const unknown = (why) => ({ ci: 'unknown', warnings: [`CI runs unknown: ${why}`] });
  const lines = text.split('\n').filter((line) => line.trim() !== '');
  if (lines.length === 0 || lines.includes('unavailable')) return unknown('GitHub could not be read');
  let runs;
  try {
    runs = lines.flatMap((line) => JSON.parse(line));
  } catch {
    return unknown("gh's output is not JSON");
  }
  if (!runs.every((run) => run?.databaseId)) return unknown("gh's output is not a list of runs");
  const warnings = [];
  const ci = runs
    .filter((run) => WORKFLOWS.includes(run.workflowName))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    .map((run) => {
      const took = minutes(run);
      if (took === 'unknown' && run.status === 'completed') {
        warnings.push(`duration of CI run ${run.databaseId} unknown: its times can't be read`);
      }
      return { run: run.databaseId, workflow: run.workflowName, result: run.conclusion || run.status, minutes: took };
    });
  return { ci, warnings };
}
