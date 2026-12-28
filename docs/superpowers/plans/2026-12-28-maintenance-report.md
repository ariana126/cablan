# Maintenance Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps are checkboxes.

**Goal:** `/maintenance-report` writes one weekly report on the health of `cablan` and commits it to `main`.

**Architecture:** Tools run in containers and leave raw output in `.tmp/maintenance/`. Pure Node scripts turn it into a facts file and compare it with the last round. A skill runs the agents, writes the report and lands it.

**Tech stack:** Node built-ins in `node:24-bookworm-slim`, Make, Knip 6.59.0, jscpd 5.5.0, Semgrep (pinned by digest).

**Spec:** `docs/superpowers/specs/2026-12-28-maintenance-report-design.md`

## Global constraints

- A round changes nothing outside `docs/maintenance/`, deletes nothing and opens no issue.
- No secret, conversation text or Nosa data in any written file. Transcripts are mounted read-only.
- A check that can't run is "not checked" with a reason, never "nothing found".
- Performance is code reading only: nothing is run, timed or measured.
- No new dependency in any project's `package.json`. `gh` runs on the host, so no token enters a container.
- First page at most 60 lines, "Needs you" at most 5 items, each explorer at most 5 findings.
- Root `CLAUDE.md` stays under 20 KB (20,480 bytes; now 19,862).

## Decisions from the pre-flight scan

- The Node image has no git, gh, docker or du. So the host side (`run-tools.sh`) runs those and leaves their
  output in `.tmp/maintenance/`; the Node scripts only read files and stdin.
- A `not-checked` result keeps `lastItems`: the items of the last round in which that check was `ok`. The next
  good round compares with those, so one failed week doesn't turn every old item into a new one. A check that
  was never `ok` before is a baseline for itself.
- The facts file keeps `docsChecked`: for each `CLAUDE.md` and ADR, the last round it was due. The next round
  copies it forward and takes the ones due longest ago.
- The report's headings are exactly `## Needs you`, `## Since last`, `## Sessions`, `## Explored`,
  `## Suggested` and `## Details`, in that order. The first page is everything above `## Details`. The items of
  "Needs you" are a numbered list.
- Tests use small invented inputs, never the repository's real files, which change. The real files are tried
  once by hand, and the result goes in the task's report.

## Review focus

Each line has a test in the task named.

- A tool crashes or prints half a JSON: its check is "not checked", and its old items are not "gone" (tasks 1, 2).
- Code moves inside a file: the item keeps its ID and isn't reported as new (task 2).
- The first round ever: totals, not hundreds of "new" items (task 1).
- A run record without "What to change": named as "not checked", not skipped (task 3).
- A second round on the same day: writes `-2` and compares with the first (task 1).

## Task 1: Compare rounds and keep findings

**Files:** create `scripts/maintenance/{facts,findings}.mjs` with `.test.mjs` beside each; modify `Makefile`.

**Produces:**
- Item: `{ id, check, title, place }`. Check result: `{ status: 'ok', items, figures }` or `{ status: 'not-checked', reason }`.
- `itemId(check, place, rule): string`
- `compareRounds(previous | null, current, dismissedIds): { baseline, new, gone, open, notChecked }`
- `roundName(date, existingNames): string`
- `parseFindings(text)` and `renderFindings(findings)`; a finding is `{ id, check, title, place, firstReport, status }` with status `open`, `gone` or `dismissed`.

- [ ] Write failing tests: new, gone and open are split by ID; a dismissed ID is in none of them; a check that is `not-checked` now puts its old items only in `notChecked`; `previous = null` gives `baseline: true` and an empty `new`; `roundName('2027-01-02', ['2027-01-02'])` is `2027-01-02-2`; findings survive parse and render unchanged; an unreadable `findings.md` throws instead of losing rows.
- [ ] Add `make test-maintenance`, call it from `run-unit-tests`, and see it fail.
- [ ] Implement, see it pass, commit.

## Task 2: Security, dead code and duplicates

**Files:** create `scripts/maintenance/run-tools.sh`, `scripts/maintenance/tools.mjs`, `tools.test.mjs`.

**Consumes:** the item and check result of task 1.
**Produces:** `parseAudit(project, text)`, `parseSemgrep(text)`, `parseKnip(project, text)`, `parseJscpd(text)`, each returning a check result. `run-tools.sh` writes `.tmp/maintenance/<tool>[-<project>].json`, or `.error` with the reason.

- [ ] Write failing tests on small invented outputs: production and development packages are apart; two outputs that differ only in line numbers give the same IDs; empty, cut-off or error JSON gives `not-checked`.
- [ ] Implement the parsers and see them pass.
- [ ] Write `run-tools.sh`: at most two tools at once, 10 minutes each. An exit code that only means "found something" is not an error. Knip runs in each project's own image, after generating the frontend's API client. Semgrep runs with metrics off. Generated code is left out.
- [ ] Run it for real. Read 10 results of each tool, and turn off rules that are mostly false alarms, with a comment saying why. Commit.

## Task 3: Sessions, CI, lessons, docs and disk

**Files:** create `scripts/maintenance/{sessions,ci,lessons,repo,disk}.mjs` with tests.

**Produces**, each returning a check result:
- `readSessions({ transcriptsDir, projectPrefix, since })`: per session its ID, active minutes, tokens, longest waits and failed command names.
- `parseCi(text)`: failed runs by job, and jobs that failed and then passed on the same commit.
- `readLessons(records)`: each "What to change" item and open manual check.
- `readRepo({ root, since, previous })`: files over 800 lines and their growth, disabled jobs, skipped tests, lint suppressions, `CLAUDE.md` sizes and missing paths, files changed in the period, and the docs due.
- `readDisk(text)`: free space, Docker, caches, worktrees, and branches with no commit for 14 days.

- [ ] Write failing tests: a repeated message ID counts once; no conversation text or command arguments in the output; a missing transcripts folder is `not-checked`; invented records with 3 and 2 lessons give 5 (try the two real ones by hand: also 3 and 2); a record without the heading is named; docs due are the changed folders' files, five others and three ADRs, never 0008, and rotate between rounds.
- [ ] Implement, reusing `parseRecord` from `scripts/run-records/record.mjs`. Import shared transcript code instead of copying it; `run-records` must behave as before.
- [ ] Run `make test-maintenance test-run-records`, both pass. Commit.

## Task 4: The two commands

**Files:** create `scripts/maintenance/{collect,check}.mjs` and `check.test.mjs`; modify `Makefile`.

**Produces:** `make maintenance-facts` writes `docs/maintenance/facts/<round>.json` and prints the comparison. `make maintenance-check` exits 1 with every problem listed.

- [ ] Write failing tests for `checkRound({ changedFiles, report, texts })`: a change outside `docs/maintenance/` fails; a missing part ("Needs you", "Since last", "Sessions", "Explored", "Suggested") fails; a 61-line first page fails; a sixth "Needs you" item fails; a private key, a GitHub or Anthropic token, or a URL with a password fails; a good report passes.
- [ ] Implement. One collector that throws must not stop the others.
- [ ] Run `make maintenance-facts` twice: the second reports 0 new and 0 gone from the scripts. Remove the trial files. Commit.

## Task 5: The skill and the rules

**Files:** create `.claude/skills/maintenance-report/SKILL.md`, `reading.md`, `exploring.md` and `starting-points.md`; modify root `CLAUDE.md` and `.github/workflows/ci.yml`.

- [ ] Write the skill with `superpowers:writing-skills`: the five steps of a round, at most three readers, two explorers and one agent that tries to disprove findings, the seven starting points of the spec, and how to dismiss an item. It never asks a question.
- [ ] It starts the app only when the sales data source is `in-memory`, and removes its own stack afterwards.
- [ ] Its last line is `maintenance-report: landed <path> <commit>` or `maintenance-report: failed <reason>`.
- [ ] `ci.yml`: add `docs/maintenance/**` to both `paths-ignore` lists.
- [ ] Root `CLAUDE.md`: name `docs/maintenance/`, and add "a move of `main` only in `docs/maintenance/` needs a rebase, not a re-run". Shorten other lines to make room. Commit.

## Task 6: One real round

- [ ] Run the whole skill on the work branch, committing the report there instead of pushing it to `main`.
- [ ] The report must show the vulnerable packages, the accessibility job that is off, and the lessons of the two run records that are still unapplied.
- [ ] You read it. What is noise gets filtered before landing.
- [ ] Whole-branch review, then a full CI run, as `ci.yml` changed. Then the run record, and landing on `main`; the first report lands with it as the baseline.

**Not in this plan:** the Friday trigger and the button, which are a separate task in Director.
