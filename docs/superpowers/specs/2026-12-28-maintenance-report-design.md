# Maintenance report

Status: approved 2026-12-28.

## Intent

Agents do most of the work here, often with nobody watching. Each session sees only its own change, so
slow problems (dead code, vulnerable packages, lessons nobody applied, checks left switched off) build up
unseen. Once a week, and whenever the owner asks, one command looks at the whole project and writes a
report. The owner reads it on Saturday and decides what to do.

## Goals

- One command, `/maintenance-report`, does a whole round, with or without a person present.
- Two types of check: **fixed checks**, the same list every round, and **exploration**, where agents have
  a goal and room to find what nobody thought of.
- The report says what changed since the last one, and fits the owner's attention: one page first,
  details after.
- All the logic lives in this repository. Whoever starts a round is a client.

## Non-goals

- **Starting rounds.** Cablan Director does that, on Saturday morning at 06:00 Tehran time and on request. That
  is a separate task in its repository. This one only gives it something to start.
- **Acting on findings.** A round changes no code, opens no issue and moves no card.
- A new CI gate, live monitoring, performance measurements, scanning container images, and checking the
  servers beyond this machine's disk.
- Changing the run records. A round reads them. It replaces the "periodic review" that their design names
  as the next task.

## What would make this a failure

- The report is long, generic or full of false alarms, so the owner stops reading it.
- A check that couldn't run reads as "nothing found".
- A round changes code, disturbs a feature being built, or puts a secret, conversation text or live Nosa
  data in git.

## Approaches

1. **A command in this repository, started from outside. Chosen by the owner**, who left both triggers to
   Director, as the client. It runs on this machine, so it can read the session transcripts, and manual and
   weekly rounds are the same command. It shares the machine and the Claude limits with running leads.
2. **The logic in Director.** Gives a button and a page, but puts rules about `cablan` in its client.
3. **A cloud scheduled task.** Doesn't need this machine, but can't see transcripts, worktrees or the disk,
   so it can't say how the sessions went. GitHub Actions has the same limit, and would need a Claude
   credential in a public repository's CI.

## A round

1. **Collect.** `make maintenance-facts` runs the scripts of the fixed checks and writes the facts file. Then
   at most three agents do the reading that the checks need.
2. **Explore.** Two explorers, each with a different starting point, look for problems.
3. **Disprove.** One fresh agent tries to disprove the claims of steps 1 and 2 that would change the report, except
   lessons and small dead code. What it disproves, with evidence, is dropped. What it can't tell is marked
   "not confirmed".
4. **Write.** The main session compares with the previous round, ranks, and writes the report.
5. **Check and land.** `make maintenance-check` must pass, then the round's files are committed.

A round works in its own worktree of `origin/main`. If the caller already started the session in a clean
worktree, the round brings it up to `origin/main` and uses it. A fresh worktree has no `.env` of the
owner's, but a reused one may, so **a round starts the app only if its sales data source is in-memory**.

## Fixed checks

The owner chose these six. Scripts collect what can be counted; agents read what needs judgment.

| Check | Script collects | Agent judges |
| --- | --- | --- |
| **Session lessons** | "What to change" items and open manual checks in the run records; duration, tokens and fix rounds; every session of the period from the transcripts (active time, tokens, longest waits, failed commands); failed CI runs by job, and jobs that failed and then passed on the same commit | which lessons were applied, where the time went, what keeps failing |
| **Security** | `npm audit` per project, production apart from development; a static scan of `backend/src` and `frontend/src` | which matter here |
| **Performance** | the source files changed in the period | slow patterns in them: a query in a loop, an unbounded list, a missing index, needless work on every render |
| **Code quality** | unused files, exports and dependencies; copied blocks; source files over 800 lines and their growth; disabled CI jobs, skipped tests, lint suppressions | which are real |
| **Docs against code** | `CLAUDE.md` files near their size limit or naming paths that seem missing; the files and ADRs due this round | whether each still says what the code does |
| **Machine disk** | free space; what Docker, caches, worktrees and old branches hold, and what grew | what looks safe to remove |

- **Performance is code reading only.** Nothing is run, timed or measured. A baseline at realistic data
  volume, the gap ADR 0006 names, would be a separate task.
- **Docs against code** covers, each round, the `CLAUDE.md` files whose folder changed, five of the others
  in turn, and three ADRs in turn, superseded ones left out. For each conflict the report says which side
  looks wrong. Rules that `lint-architecture` already enforces aren't checked again. Missing paths are only
  candidates: many are package names or shortened paths.
- **Machine disk only reports.** Nothing is deleted, since an unused volume may hold data someone wants.
- The transcript script outputs figures, session IDs and command names only, as `run-records` does. The
  agent may open the slowest few sessions to explain where the time went, in its own words.
- The period is since the previous round, or 30 days for the first. One exception: jobs that failed and then
  passed are looked for over at least the last 30 days, or each would be "gone" after a week without it.
  If the sessions or CI runs couldn't be read in a round, no later one covers its period, and the next report says so.
- Each item a script finds gets an ID that stays the same between rounds (built from the check, the file or
  package and the rule, never a line number), so the script can work out new, gone and still open. The rule of a
  vulnerable package includes its advisories, so one more makes it new, also when the package was dismissed.
- What an agent finds, and its verdict on each lesson, is kept in `findings.md`. A lesson that was done
  counts as gone, though its text stays in the record. A record whose suggested changes can't be found is
  named as "not checked", never skipped silently.
- **A check that fails is recorded as "not checked", with the reason**, and the round goes on. Its old
  items are neither open nor gone.
- Generated code (the API client, the Prisma client) is left out.

Prefer maintained tools: Knip for dead code, jscpd for duplication, Semgrep for the static scan. Their
versions are pinned and they run in throwaway containers. None becomes a dependency of a project.

## Exploration

The brief is a goal: *find something that will hurt this product or the people building it, that no fixed
check covers, and prove it.*

**Starting points** are a list in the skill's folder. Each round takes the two used longest ago, so that
rounds don't repeat each other. The first list:

- follow one record through the whole system, from the screen to the database and back
- a new employee's first day in the app, in the dev stack
- each role: what it can reach and what it should
- two features that touch the same data and were built weeks apart
- tests that would pass if the feature were broken
- what breaks with ten times the data, or when something outside is down
- free choice: the explorer picks, and says why

**Rules:**

- A finding needs evidence: a file and line, a reproduction, or a session's ID and what happened there in
  the agent's own words. It also says who is hurt and how badly.
- At most five findings per explorer. "Nothing found" is a valid answer, and the report says it.
- Explorers get the list of known and dismissed findings, and don't report those again unless something
  changed.
- When a finding could come back, the report suggests a fixed check for it. The owner decides.
- Explorers may run the app only on the dev stack of the round's own worktree, with test data they create,
  and remove it afterwards. They never use staging, production or Nosa.

## What it writes

Everything is under `docs/maintenance/`:

- `reports/YYYY-MM-DD.md`: the report. A second round on one day gets `-2`.
- `facts/YYYY-MM-DD.json`: what the scripts found, with the same name as the report. Next round compares
  with it.
- `findings.md`: every finding an agent made, every lesson, and every dismissed item of a script, with its ID,
  first report and status: `open`, `gone` or `dismissed`. Each round re-checks the open ones.

**The owner dismisses an item** by telling Claude to, in any session. A dismissed item stays out of the
reports. `make maintenance-dismiss ID=<ID>` changes its status on `origin/main`, and commits and pushes that file
alone, as `docs(maintenance): dismiss <ID>`. The request is the approval. A hand edit counts once it is pushed.

The report, in English:

```
# Maintenance report, 2 January 2027

Needs you     at most 5 items, most serious first: what, why it matters, what to do about it
Since last    new, gone and still open, the scripts' items apart from agents' findings and lessons; what wasn't checked
Sessions      how the work went and where time was lost
Explored      the two starting points, and each finding with its evidence
Suggested     new fixed checks, if any
--- details   one short section per fixed check
```

Everything above "details" fits in 60 lines. The first round is a baseline: it says so, and shows totals
in place of "new".

**The repository is public, and the owner chose to keep the reports in it.** So a security finding names
the problem and its place, without steps to exploit it. No secret, Nosa data or conversation text goes into
any of these files.

## Landing

- `make maintenance-check` fails if anything outside `docs/maintenance/` changed, if the report lacks a part
  or its first page is too long, if a file holds something that looks like a secret, or if `findings.md` lost a row
  or changed a dismissed one. The owner's own dismissals are commits outside a round, which it doesn't check.
- The files land on `main` as one commit, `docs(maintenance): report YYYY-MM-DD`. Nobody approves the
  message, also when a person is present. No CI run is needed.
- If `main` moved, the round rebases, takes out what the owner dismissed meanwhile, and pushes. It never force-pushes.
- **A report must not cost a running feature another CI run.** The landing rule in the root `CLAUDE.md`
  gets an exception: a move of `main` that touches only `docs/maintenance/` needs a rebase, not a re-run.
  The owner's `CLAUDE.local.md` says the opposite and wins on this machine, so it needs the same line. It
  isn't committed: the main session changes it in the main checkout, with the owner's approval.
- `ci.yml` ignores Markdown but not the facts files, so `docs/maintenance/**` joins its `paths-ignore`.
  Otherwise promoting only a report would start a full CI run and a staging deploy.

## What a client can rely on

- It starts a Claude session in this repository, or in a worktree of it, with `/maintenance-report` as the
  prompt. A round takes no arguments and never asks a question.
- The session needs a shell, Docker, `gh`, and permission to read Claude's transcripts. Without the last,
  the checks that need them are "not checked".
- The round's last message ends with one line: `maintenance-report: landed <path> <commit>` or
  `maintenance-report: failed <reason>`.
- `make maintenance-findings` prints the findings as JSON, and `make maintenance-dismiss ID=<ID>` dismisses one
  ([design](2026-12-29-maintenance-findings-commands-design.md)).
- One round at a time is the client's job. Two at once can't damage anything, but waste tokens.

## Changes to the rules

In the root `CLAUDE.md`, which is almost at its 20 KB limit, so something must be shortened to make room:
`docs/maintenance/` joins the list of cross-cutting documents, and "Landing" gets the exception above.
Everything else about rounds stays in the skill.

## How we know it works

- Unit tests for the scripts on small invented inputs: comparing two rounds, stable IDs, a check that
  fails, a dismissed item, and each refusal of `maintenance-check`. They join `run-unit-tests`.
- One real round, whose report the owner reads. It must show what is already known today: the vulnerable
  packages, the accessibility job that is off, and the unapplied lessons of the two run records.
- A second round right after it reports nothing new from the scripts.

## Left to the builder

The tools' settings and noise filters, the facts file's layout, the wording of the agents' briefs, which
models they use, and how the skill is split into files.
