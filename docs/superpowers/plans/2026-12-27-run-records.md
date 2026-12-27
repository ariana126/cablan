# Run Records Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every planned feature leaves one record of how its build went, and one page compares them.

**Architecture:** Small Node modules in `scripts/run-records/`: two read figures (Claude Code transcripts, `gh` output), one renders and refreshes a record, one renders the index. Two thin command files do the input and output. Root `make` targets run them in the Node image, with `gh` on the host.

**Tech Stack:** Node 24 built-ins only (`node:test`, `node:fs`, `node:readline`), GNU Make, Docker, `gh`.

**Spec:** [the design](../specs/2026-12-27-run-records-design.md)

## Global Constraints

- Node built-ins only, run through the Makefile's existing `node:24-bookworm-slim` pattern. No `package.json`.
- A figure that can't be read is the string `unknown`, with a warning on stderr, and the exit code is 0. Only wrong arguments fail, with exit code 2.
- No conversation text in any output: only timestamps, models, agent types, branch names and token counts come out of transcripts. Transcripts are mounted read-only.
- Each API message (`message.id`) is counted once, across all files.
- Tokens are recorded, never money.
- Test data is invented. Never copy a real transcript into the repository.
- Follow the style of `scripts/acceptance-scope/` and `scripts/board-advance/`: ES modules, 2 spaces, single quotes, tests beside the code as `*.test.mjs`.
- Run tests with `make test-run-records`. Never run the heavy targets this machine refuses.
- Run each `git` command on its own, not joined to `cd`, pipes or heredocs.

## Review Focus

- A refresh after the transcripts are gone must keep the figures saved earlier, not replace them with `unknown`.
- A refresh must not bring back text that was replaced with `[removed]` in the ledger.
- Files written by the container must belong to the user, not to root.
- Transcripts of sibling projects (`cablan-director`, `cablan-meetings`) must not be counted, although their folder names begin the same way.
- The last line of a transcript in use can be cut off: skip that line and keep the rest.

---

### Task 1: Read the figures

**Files:**
- Create: `scripts/run-records/transcripts.mjs`, `scripts/run-records/ci-runs.mjs`
- Test: `scripts/run-records/transcripts.test.mjs`, `scripts/run-records/ci-runs.test.mjs`
- Modify: `Makefile` (`test-run-records` after `board-advance`; add it to `.PHONY` and as the last line of `run-unit-tests`)

**Interfaces:**
- Produces: `async readFigures({ transcriptsDir, projectPrefix, branches }) -> { started, ended, agents, warnings }`
  - `started`, `ended`: ISO strings, or `'unknown'`
  - `agents`: `'unknown'`, or an object keyed by agent type, `main` first and the others in alphabetical order. Each value: `{ dispatches, models, active_minutes, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens }`
  - `warnings`: `string[]`
- Produces: `parseCiRuns(text) -> { ci, warnings }`, where `ci` is `'unknown'` or `[{ run, workflow, result, minutes }]`, oldest first

**How transcripts are laid out** (`transcriptsDir` is `~/.claude/projects`):
- One folder per working directory. Read the folder named exactly `projectPrefix`, and those that start with `projectPrefix + '--claude-worktrees-'`. No others.
- `<folder>/<session>.jsonl` is a main session: agent type `main`.
- Any `*.jsonl` below `<folder>/<session>/subagents/`, at any depth, is one sub-agent. Its type is `agentType` in the `.meta.json` beside it (`agent-x.jsonl` and `agent-x.meta.json`), else `attributionAgent` of a row, else `unknown`.
- A row is one JSON object. Rows used: `gitBranch` is in `branches`, and `timestamp` is set. Token counts come from rows with `type: 'assistant'`: `message.id`, `message.model`, and `message.usage` with `input_tokens`, `output_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`.
- Files are large (1 GB in all): read them line by line, never whole.

**Rules:**
- `dispatches` is the number of files of that type with at least one used row.
- One message is stored as several rows. If their usage differs, use the row with the most `output_tokens`.
- `active_minutes`: per file, add the gaps between consecutive used rows, leaving out gaps over 10 minutes. Add the files up and round to whole minutes.
- `models`: unique and sorted, without `<synthetic>`.
- A missing folder, or no used row at all, gives `'unknown'` for `started`, `ended` and `agents`, with one warning.
- If used assistant rows exist but none has a readable `message.usage`, the four token fields are `'unknown'`, with a warning.

- [ ] **Step 1: Write the failing transcript tests.** Build folders in `mkdtemp` with a `row({ branch, at, id, output, ... })` helper. Tests and assertions:
  - `counts a message stored in several rows once`: 3 rows, id `m1`, output 100 → `agents.main.output_tokens === 100`
  - `uses the row with the most output tokens`: `m1` with 1, then 100 → 100
  - `separates two features built in one session`: rows on `wip/1-a` and `wip/2-b`; asking for `wip/1-a` gives only its tokens, `started` and `ended`
  - `adds up several branches of one feature`
  - `groups sub-agents by type`: two `backend-engineer` files → `dispatches === 2`, tokens added
  - `falls back to attributionAgent, then unknown`
  - `leaves waits over 10 minutes out of the active time`: rows at 0, 5 and 45 min → `active_minutes === 5`
  - `ignores sibling projects`: `-p-cablan-director` is not read when the prefix is `-p-cablan`
  - `reads worktree folders`: `-p-cablan--claude-worktrees-x` is read
  - `skips a line that is cut off`: the last line is `{"type":"assi`; the other rows still count
  - `reports unknown when the folder is missing`: all three `'unknown'`, `warnings.length === 1`
  - `reports unknown tokens when usage has an unknown shape`
  - `returns no conversation text`: a row's content holds `SECRET-TEXT`; `JSON.stringify(result)` doesn't include it
- [ ] **Step 2: Write the failing CI tests.** Input is one line per branch: the JSON array printed by `gh run list --json databaseId,workflowName,conclusion,status,createdAt,startedAt,updatedAt`, or the word `unavailable`.
  - `lists the CI runs oldest first`: a run started 14:15:16Z and updated 14:33:41Z → `{ run: 2, workflow: 'CI', result: 'failure', minutes: 18 }`
  - `keeps only CI and CI (scoped)`: a `Deploy staging` run is left out
  - `joins the runs of several branches`
  - `shows the status of a run that has not finished`: `conclusion: ''`, `status: 'in_progress'` → `result: 'in_progress'`, `minutes: 'unknown'`
  - `reports unknown when GitHub could not be read`: `unavailable` → `ci === 'unknown'`, one warning
  - `no runs is an empty list, not unknown`: `[]` → `[]`
- [ ] **Step 3: Add the make target** `test-run-records: ## Run the run-records scripts' tests`, running `$(SCOPE_NODE) --test 'scripts/run-records/*.test.mjs'`. Run it. Expected: FAIL, modules not found.
- [ ] **Step 4: Implement both modules.** Run `make test-run-records`. Expected: PASS.
- [ ] **Step 5: Commit** as `feat(run-records): read a run's figures from transcripts and CI`.

### Task 2: Write the record

**Files:**
- Create: `scripts/run-records/record.mjs`, `scripts/run-records/run-record.mjs`
- Test: `scripts/run-records/record.test.mjs`, `scripts/run-records/run-record.test.mjs`
- Modify: `Makefile` (`run-record`, before `test-run-records`; add it to `.PHONY`)

**Interfaces:**
- Consumes: `readFigures`, `parseCiRuns` (Task 1)
- Produces: `parseRecord(text) -> { header, lessons, notes, ledger }`, which throws on text without a header; `renderRecord({ header, lessons, notes, ledger }) -> string`; `refreshRecord(previous | null, figures) -> { record, warnings }`; `findSpec(planText, planName, specFiles: string[]) -> string` (a file name, or `'none'`)

**The file**, `docs/superpowers/runs/<plan name>.md`:

```markdown
---
schema: 1
feature: finance-proforma-items
spec: docs/superpowers/specs/2026-12-27-finance-proforma-items-design.md
plan: docs/superpowers/plans/2026-12-27-finance-proforma-items.md
issues: []
branches: ["wip/190-finance-proforma-items"]
outcome: unknown
started: 2026-12-28T09:10:00.000Z
ended: 2026-12-28T13:45:00.000Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":40,"input_tokens":1,"output_tokens":2,"cache_read_tokens":3,"cache_write_tokens":4}
ci:
  - {"run":51400000001,"workflow":"CI","result":"failure","minutes":18}
fix_rounds: unknown
---

# Run: finance-proforma-items

## Lessons

_To write: where the spec or plan was wrong, what CI caught that reviews missed, suggested changes. At most 20 lines, or "None"._

## Notes from the tasks

_To write: concerns and departures from the plan, quoted from the task reports, or "None"._

## Ledger

<progress.md, verbatim>
```

**Rules:**
- The header is YAML whose values are plain words or JSON. Write a string bare when it matches `/^[\w./:-]+$/`, else as JSON. When reading, try `JSON.parse`, else take the text as it is, so `outcome: landed` typed by hand works. An empty `ci` is written `ci: []`, an unknown one `ci: unknown`; `agents` likewise.
- `feature` is the plan name without its date.
- `issues`, `outcome` and `fix_rounds` are written by hand: a refresh never changes them. Nor does it change Lessons or Notes.
- Figures: a new value replaces the old one, except that `unknown` never replaces a known value; then the old one stays, with a warning.
- Ledger: everything after the first `## Ledger` line. A refresh takes the workspace's `progress.md` if it exists, except when the saved ledger contains `[removed]`; then the saved one stays, with a warning. If there is neither, write `_No ledger was found._`, with a warning.
- `findSpec`: the first `specs/….md` link on a line that contains `Spec`, if that file exists; else `<plan name>-design.md`; else the first existing `specs/….md` link anywhere in the plan; else `'none'`.
- The ledger is at `.superpowers/sdd/<plan name>/progress.md`.

**The command:** `node run-record.mjs --plan <path> --branch <name>… --transcripts <dir> --project-prefix <name>`, run from the repository root, with the CI lines on stdin. It writes the file, creating `runs/` if needed, and prints its path. Exit code 2, with a usage line, when `--plan` or `--branch` is missing, or the plan isn't an existing file in `docs/superpowers/plans/`. An existing record that can't be parsed is never overwritten: warn, leave it, exit 0.

**The make target:** `run-record: ## Create or refresh a feature's run record (PLAN=<plan file> BRANCH="<branch> ...")`
- Missing `PLAN` or `BRANCH`: usage line on stderr, exit 2.
- For each branch, run on the host `gh run list --branch "$b" --limit 100 --json databaseId,workflowName,conclusion,status,createdAt,startedAt,updatedAt`, or print `unavailable` if it fails. Pipe the lines into the container.
- Project prefix: the main checkout's absolute path with every character outside `[A-Za-z0-9]` replaced by `-`. The main checkout is the folder that holds `git rev-parse --path-format=absolute --git-common-dir`, which is also right inside a worktree.
- Mount `${CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects` read-only at `/transcripts`, only if it exists, since Docker would otherwise create it as root.
- Run the container with `--user "$(id -u):$(id -g)"`.

- [ ] **Step 1: Write the failing tests for `record.mjs`:**
  - `renders and parses back the same record`
  - `reads values typed by hand`: `outcome: landed`, `issues: [190, 191]`, `fix_rounds: 2` → `'landed'`, `[190, 191]`, `2`
  - `a refresh keeps the written parts`: lessons, notes, issues, outcome and fix_rounds survive; `ended` and `ci` are updated
  - `unknown never replaces a known figure`
  - `keeps the saved ledger when the workspace is gone`
  - `keeps a ledger with [removed] in it`
  - `keeps a ledger verbatim`: one that contains `## Ledger`, `---` and `# headings` survives two refreshes unchanged
  - `findSpec` cases: linked on the Spec line; linked file missing but same name exists; link elsewhere only; nothing → `'none'`
- [ ] **Step 2: Write the failing tests for the command**, running it as a child process in a temporary repository folder:
  - `creates a record`; `a second run keeps edits`; `fails with 2 without a plan`; `fails with 2 for a plan that does not exist`
  - `succeeds with unknown figures when transcripts and GitHub are both unavailable`: exit code 0, warnings on stderr
  - `never overwrites a record it cannot parse`: file unchanged, exit code 0
- [ ] **Step 3: Run** `make test-run-records`. Expected: the new tests FAIL.
- [ ] **Step 4: Implement both files and the make target.** Run `make test-run-records`. Expected: PASS.
- [ ] **Step 5: Try it on a real session, without committing the output.** Run `make run-record PLAN=<the plan of #184> BRANCH=wip/184-sales-cash-plan`, then the same for #185 with `BRANCH=wip/185-invoices-without-proforma`. Find the plans with `ls docs/superpowers/plans`. Expected: two records with different figures; #184 lists `backend-engineer`, `frontend-engineer`, `qa-engineer`, `general-purpose` and `main`; the files belong to the current user; no conversation text. Put both headers in the report, then delete the two files.
- [ ] **Step 6: Commit** as `feat(run-records): make run-record writes a feature's run record`.

### Task 3: Build the index

**Files:**
- Create: `scripts/run-records/index.mjs`, `scripts/run-records/run-index.mjs`, `docs/superpowers/runs/README.md` (generated)
- Test: `scripts/run-records/index.test.mjs`
- Modify: `Makefile` (`run-index`, after `run-record`; add it to `.PHONY`), `.claude/hooks/guard-generated-files.sh`

**Interfaces:**
- Consumes: `parseRecord(text)` (Task 2)
- Produces: `renderIndex(files: { name, text }[]) -> { text, warnings }`

**Rules:**
- Columns: Date, Feature (link to the record), Spec (link, or `none`), Outcome, Duration, Active, Output tokens, All tokens, CI rounds, CI failed, Fix rounds.
- Newest first by file name; for the same date, the later `ended` first.
- Duration is `ended - started`, Active the sum of `active_minutes`; both shown as `4h 35m` or `35m`. Tokens are shown as `61k` or `1.2M`. All tokens is the sum of the four counts. If a value it needs is `unknown`, the cell says `unknown`.
- CI failed counts results of `failure`; cancelled runs count as rounds only.
- A record that can't be parsed gets a row with its file name and `unreadable`, with a warning. The other rows are unaffected.
- The text above the table, exactly: `# Run records`, then `Generated by \`make run-index\`; don't edit it. The design is [here](../specs/2026-12-27-run-records-design.md).`, then `Duration is from the first to the last message on the feature's branches, waiting included. Active leaves out gaps of over 10 minutes and adds up agents that worked at the same time.`
- With no records, `No records yet.` replaces the table.
- `run-index: ## Rebuild the table that compares the run records` runs in the container with the same `--user` as `run-record`.
- The hook refuses `docs/superpowers/runs/README.md` and says: `the table of run records, built from the records beside it. Run \`make run-index\`; if it conflicts in a rebase, run it again instead of merging by hand.`

- [ ] **Step 1: Write the failing tests:** `newest first`; `links the spec, or says none`; `shows unknown figures`; `one malformed record does not hide the others`; `says when there are no records`; `formats durations and tokens` (275 min → `4h 35m`; 61,000 → `61k`; 1,234,567 → `1.2M`); `counts cancelled runs as rounds, not failures`; `escapes a pipe in a cell`.
- [ ] **Step 2: Run** `make test-run-records`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement, add the target and the hook rule.** Run the tests. Expected: PASS. Pipe `{"tool_input":{"file_path":"docs/superpowers/runs/README.md"}}` into the hook. Expected: `permissionDecision` is `deny`.
- [ ] **Step 4: Run** `make run-index` and check that the generated README says `No records yet.`
- [ ] **Step 5: Commit** as `feat(run-records): make run-index compares the runs`.

### Task 4: The rules

The main session does this one, as root `CLAUDE.md` is its file.

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1:** In the "Cross-cutting documents" sentence, add `superpowers/runs/` (how each feature's build went; `make run-record`), and say that `retros/` is what came before it.
- [ ] **Step 2:** Under "How work is done", before "Landing", add:

```markdown
- **Every feature built from a plan leaves a run record**, `docs/superpowers/runs/<plan name>.md`, abandoned
  ones too (design: `docs/superpowers/specs/2026-12-27-run-records-design.md`).
  1. When the final review is clean, **before the skill deletes the plan's workspace**, run
     `make run-record PLAN=<plan file> BRANCH="<wip branch> …"`. Fill in "Notes from the tasks", replace any
     secret or Nosa data with `[removed]`, and commit it on the work branch.
  2. After the green run, run it again, write the lessons (20 lines at most), `issues`, `outcome` and
     `fix_rounds`, then run `make run-index`.
```

- [ ] **Step 3:** In "Landing", let the `docs(<feature>): …` commit hold the run record and index as well as changed `CLAUDE.md` files, and say that these need no new CI run.
- [ ] **Step 4:** Run `wc -c CLAUDE.md`. Expected: under 20480.
- [ ] **Step 5: Commit** as `docs(claude-md): every planned feature leaves a run record`.
