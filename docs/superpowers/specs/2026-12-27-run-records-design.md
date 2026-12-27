# Run records

Status: approved 2026-12-27.

## Intent

Agents do most of the work here on their own, often with nobody watching. The owner wants to track how
that work goes: how long it takes, what it costs, where it goes wrong, and whether that improves.

The retros in `docs/retros/` did this until `/develop-feature` was replaced by superpowers. They had two
weaknesses: agents filled in the figures by hand, so they weren't reliable or comparable, and nothing
showed the runs side by side. Superpowers keeps a ledger of each run, but deletes it once the final review
is clean.

## Goals

- Every feature built leaves one record in git, whether a person or Cablan Director started it.
- Scripts collect the figures; agents write only what needs judgment.
- One page compares all the runs.
- The mechanism and its rules live in this repository. Director's leads follow them because they follow
  this repository's instructions, so Director's prompts don't change.

## Non-goals

- **Live monitoring and alerts.** A record shows a run that has finished or been given up.
- **A page in Cablan Director.** It may read the records later; the header is made for that.
- **The periodic review**: every 10 runs or so, an agent reads the records, finds problems that repeat and
  proposes changes. It is the next task. This one only makes sure it will have what it needs.
- Converting the old retros. They stay as they are.
- Changing the superpowers skills, CI or the definition of done.

## What would make this a failure

- A missing figure or a changed transcript format stops a feature from landing.
- Records turn into long essays that nobody reads.
- A secret, conversation text or live Nosa data ends up in git.

## Approaches

1. **Records in git, with figures from a script. Chosen by the owner.** Uses data that already exists,
   needs no running service, and works for every session. Shows nothing live, and depends on Claude Code's
   transcript format, which is internal and may change.
2. **A "Runs" page in Cablan Director.** Live, but the most work, and it would put the logic in a client
   of this repository. It can be built later on top of the records.
3. **OpenTelemetry with a dashboard.** A supported interface, with live charts and alerts. But it mostly
   repeats figures the transcripts hold, needs an always-running service on the machine that carries
   staging, and knows nothing about plans, rulings or CI rounds. It can be added later beside the records.

Copying the whole `.superpowers/sdd/` folder into git was ruled out: the briefs repeat the plan and the
review packages repeat the commits.

## The record

`docs/superpowers/runs/YYYY-MM-DD-<slug>.md`, with the date and slug of the feature's plan. **One record per
feature**, even when one session builds several: each feature has its own `wip/…` branch, and every
transcript row names the branch it was written on. A session that did the work on its first branch, before
the wip branch existed, needs that branch named too; the script warns about branches left out.

| Part | Written by | Holds |
| --- | --- | --- |
| Header (YAML front matter) | script, except the fields marked * | the figures below |
| Lessons | main session, 20 lines at most | where the spec or plan was wrong; what CI caught that the reviews missed; suggested changes, each naming the file it would change. "None" is a valid answer |
| Notes from the tasks | main session | concerns and departures from the plan, quoted from the task reports |
| Ledger | script | `progress.md`, verbatim |

The header:

- `schema: 1`, so that readers survive a later change
- `feature`, `spec`, `plan`, `issues`*, `branches`
- `spec` is found by the script: the spec the plan links to, else the one with the plan's name
  (`specs/<plan name>-design.md`), else `none`. `none` means the feature had no spec; `unknown` stays for
  what the script couldn't tell
- `outcome`*: `landed` or `abandoned`
- `started`, `ended`: the first and last transcript row on the feature's branches
- `agents`: for each agent type, its dispatches, models, active time, and input, output, cache-read and
  cache-write tokens. The main session is one of them
- `ci`: for each run on the feature's branches, its ID, workflow, result and duration
- `fix_rounds`*: how many review fix rounds the ledger shows

Tokens are recorded, not money: prices change, and a reader can work the cost out.

## The commands

Two root `make` targets, with their script and tests in `scripts/run-records/`, built like
`scripts/acceptance-scope/`: Node built-ins only, in the same Node image.

- **`make run-record PLAN=<plan file> BRANCH="<branch> …"`** creates the record or refreshes it. Running it
  again updates the script's figures, keeps everything a person or agent wrote, and keeps the saved ledger
  if the workspace is gone. With the same branches it never replaces a saved figure with a smaller one.
- **`make run-index`** writes `docs/superpowers/runs/README.md`: one row per record, newest first, with a link to
  its spec (or "none"), the outcome, duration, tokens, CI rounds, how many failed, and fix rounds.

A `test-run-records` target joins the other script tests in `run-unit-tests`, so CI runs it.

Rules for the script:

- **It never blocks a landing.** A figure it can't read becomes `unknown`, with a warning, and it exits 0.
  Only wrong arguments fail.
- **It copies no conversation text** from the transcripts: only timestamps, models, agent types, branch
  names and token counts. They are mounted read-only.
- **It counts each message once.** One API message is stored as several transcript rows with the same
  message ID, so adding up rows would inflate the tokens.
- **It reads GitHub through the host's `gh`** and passes the result in, so no token enters the container.

## When it happens

1. **The final review is clean, before the skill deletes the workspace:** run `make run-record`, and copy
   the notes from the task reports. This saves the ledger. Commit it on the wip branch.
2. **After the green CI run:** run `make run-record` again for the CI rounds and final figures, write the
   lessons, and run `make run-index`.
3. **Landing:** the record and the index go in the `docs(<feature>)` commit. They differ from the tree CI
   checked only in Markdown under `runs/`, so CI isn't run again.

An **abandoned** feature gets a record too, landed alone as a `docs(<feature>)` commit. Small work done
without a plan gets none.

Before committing, the main session reads the ledger and notes for secrets and Nosa data, and replaces any
it finds with `[removed]`. This is the one permitted change to the ledger's text.

## Changes to the rules

In the root `CLAUDE.md` (now 18.2 KB, limit 20):

- `docs/superpowers/runs/` joins the list of cross-cutting documents.
- "How work is done" gains one bullet with the steps above, in a few lines, linking here for the rest.
- "Landing" allows the record and the index in the `docs(<feature>)` commit, and says that they need no new
  CI run.

`runs/README.md` joins the paths that `guard-generated-files.sh` protects. If two features land close
together and it conflicts, run `make run-index` again instead of merging it by hand.

## Known limits

- The record can't include the cost of its own last step, the landing.
- Work done on `main` or on a session's first branch, such as design or reading before the wip branch
  exists, isn't attributed to a feature.
- Transcripts exist only on the machine that ran the session, and Claude Code deletes old ones. A record
  made late or elsewhere has `unknown` figures.
- A session that dies and is never resumed leaves no record.

## How we know it works

- Unit tests on small invented transcripts: repeated message IDs, two features in one session, sub-agents,
  a missing folder, an unknown format, and a second run that keeps the written parts.
- A trial on a real past run, the session that built #184 and #185, gives two separate sets of figures.
  Its ledger is gone, so the trial's output isn't committed.
- The next feature built lands with a record and a row in the index.

## Left to the builder

The names inside the script, the exact YAML layout, how active time leaves out long waits (state the rule in
the index), and the index's wording.
