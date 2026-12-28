// The CI runs of a period, as a check result. Only job names, commits and run IDs come out: never a branch,
// a run's title or its log.
import { itemsOf, notChecked, parseJson, textOf, Unusable } from './check-result.mjs';

// It checks what the person who dispatched the run typed, so passing the next time isn't the job's doing.
const CHECKS_INPUTS = 'Check the selection';
const FAILED = ['failure', 'timed_out', 'startup_failure'];

// Our jobs' names look like this. Any other name may hold anything, so it is only counted.
const PUBLISHABLE = /^[A-Za-z][A-Za-z0-9 ()[\],/-]{0,59}$/;
const OTHER = 'other';

/** A job's name without its shard, and without the job of ci-scoped.yml that calls it. */
function jobName(name) {
  const job = String(name)
    .replace(/^CI \/ /, '')
    .replace(/ \(shard [^)]*\)/, '');
  return PUBLISHABLE.test(job) ? job : OTHER;
}

/** A run's jobs as name → 'failure' or 'success'. A job of several shards fails with any of them. */
function outcomes(jobs) {
  const byName = new Map();
  for (const { name, conclusion } of jobs) {
    const job = jobName(name);
    if (FAILED.includes(conclusion)) byName.set(job, 'failure');
    else if (conclusion === 'success' && !byName.has(job)) byName.set(job, 'success');
  }
  return byName;
}

const timesText = (count) => ({ 1: 'once', 2: 'twice' })[count] ?? `${count} times`;

/**
 * `text` is ci.json of run-host.sh, or { reason } when there is none. It holds { runs, jobs }: `runs` are
 * those of `gh run list` with their `attempt`, and `jobs` has { run, attempt, jobs } for each attempt of the
 * failed runs, the repeated ones and the others on a failed run's commit. `jobs` is null when it couldn't be
 * read; those attempts are in the figures as `unreadJobs`, since a failure in them would be missed.
 * Flaky jobs are looked for in all these runs, 30 days or more, so that one isn't "gone" in a week without it.
 * The other figures count only the runs since `since`, the first day of the period.
 */
export function parseCi(text, since) {
  try {
    if (!since) throw new TypeError('expected the start of the period');
    const { runs, jobs } = parseJson(textOf(text, 'CI runs'));
    if (!runs.every((run) => run.databaseId && run.headSha && run.createdAt))
      throw new Unusable("GitHub's list of runs has an unexpected shape");
    const byId = new Map(runs.map((run) => [run.databaseId, run]));
    const attempts = jobs
      .map((entry) => ({ ...entry, info: byId.get(entry.run) }))
      .sort((a, b) => a.info.createdAt.localeCompare(b.info.createdAt) || a.run - b.run || a.attempt - b.attempt);

    const inPeriod = (id) => byId.get(id).createdAt >= since;
    const failedRunsOf = new Map();
    const failedRuns = new Set(runs.filter((run) => FAILED.includes(run.conclusion)).map((run) => run.databaseId));
    const failedBefore = new Map();
    const flaky = [];
    for (const { run, jobs: list, info } of attempts) {
      for (const [job, outcome] of outcomes(list ?? [])) {
        // Scoped runs test different areas, so only those of the same areas say anything about each other.
        const scope = info.workflowName !== 'CI' && /acceptance/i.test(job) ? info.displayTitle : '';
        const key = JSON.stringify([info.headSha, job, scope]);
        if (outcome === 'failure') {
          failedRuns.add(run);
          if (inPeriod(run)) failedRunsOf.set(job, (failedRunsOf.get(job) ?? new Set()).add(run));
          failedBefore.set(key, run);
        } else if (failedBefore.has(key) && job !== CHECKS_INPUTS && job !== OTHER) {
          flaky.push({ job, commit: info.headSha, failedRun: failedBefore.get(key), passedRun: run });
          failedBefore.delete(key);
        }
      }
    }
    const asked = new Set(attempts.map((entry) => entry.run));
    const unreadJobs = [
      ...attempts.filter((entry) => !entry.jobs).map(({ run, attempt }) => ({ run, attempt })),
      ...runs
        .filter((run) => failedRuns.has(run.databaseId) && !asked.has(run.databaseId))
        .map((run) => ({ run: run.databaseId, attempt: run.attempt })),
    ];
    if (unreadJobs.length > 0 && !attempts.some((entry) => entry.jobs)) {
      throw new Unusable("the runs' jobs couldn't be read from GitHub");
    }

    const { items, add } = itemsOf('ci');
    for (const [job, cases] of Map.groupBy(flaky, (each) => each.job)) {
      add(job, 'flaky', `${job}: failed, then passed on the same commit, ${timesText(cases.length)}`);
    }
    const failedJobs = Object.fromEntries(
      [...failedRunsOf].map(([job, of]) => [job, of.size]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    );
    return {
      status: 'ok',
      items,
      figures: {
        runs: runs.filter((run) => inPeriod(run.databaseId)).length,
        failedRuns: [...failedRuns].filter(inPeriod).length,
        failedJobs,
        flaky,
        flakyNote: 'from the runs of the last 30 days, or of the period when that is longer',
        unreadJobs,
      },
    };
  } catch (error) {
    return notChecked(error, "GitHub's answer has an unexpected shape");
  }
}
