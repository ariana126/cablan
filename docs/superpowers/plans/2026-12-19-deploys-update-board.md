# Deploys Update the Board Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A successful staging deploy moves its cards Staging Freeze → Staging, and a successful production deploy moves its cards Production Freeze → Production, on project 7.

**Architecture:** A root Node script on built-ins only (`scripts/board-advance/`), run by a root Make target in the same `node:24-bookworm-slim` image as `acceptance-scope`. The Makefile pipes `git log <sha> --format=%B` into it; the script reads the board over GitHub's GraphQL API and moves the cards whose issue those messages name. Each deploy workflow gets a last, `continue-on-error` job that calls the target.

**Tech Stack:** Node 24 built-ins (`fetch`, `node:test`), GNU Make, GitHub Actions, GitHub GraphQL (Projects v2).

**Spec:** `docs/superpowers/specs/2026-12-19-deploys-update-board-design.md`

## Global Constraints

- Orchestrator-owned files only: `scripts/`, the root `Makefile`, `.github/workflows/`, root `CLAUDE.md`. No subproject is touched, so no sub-agent is dispatched.
- No npm dependencies: Node built-ins only, like `scripts/acceptance-scope/`.
- Board defaults: owner `ariana126`, project `7`, repository `ariana126/cablan`, Status field `Status`. Column names exactly `Staging Freeze`, `Staging`, `Production Freeze`, `Production`.
- Token secret name: `PROJECT_BOARD_TOKEN`. Missing token → a `::warning::` and exit 0, nothing moved.
- A board failure never turns a deploy red (job-level `continue-on-error: true`), and the job runs only after the deploy job(s) succeeded.
- Only cards in the `FROM` column move; a card anywhere else is never touched.
- Workflows call a Make target, never inline the logic (root `CLAUDE.md`).
- Every third-party action pinned by commit SHA, as the existing workflows do (reuse their `actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09 # v5.1.0`).

## Review Focus

1. **`#n` boundaries** — `#15` must not match issue 1; `#152.`, `(#152)`, `#152,` and a line-ending `#152` must match 152; `ariana126/cablan#152` counts as 152. (Task 1 test.)
2. **Foreign cards** — a board item that is a draft, a pull request, or an issue of another repository is never moved, even when its number appears in a commit. (Task 1 test.)
3. **More than 100 board items** — the script must page through every item, or a card past the first page silently never moves. (Task 2: paging; verified with `--dry-run`.)
4. **A renamed or missing column** — `FROM` or `TO` not among the Status options: exit 1 naming the missing column, nothing moved. (Task 1 test on `resolveOption`.)
5. **Re-runs** — running twice for the same deploy moves nothing the second time and doesn't fail. (Task 1 test: a card already in `TO` is not chosen.)

---

### Task 1: Pure logic — which cards move

**Files:**
- Create: `scripts/board-advance/advance.mjs`
- Test: `scripts/board-advance/advance.test.mjs`

**Interfaces:**
- Produces:
  - `issueNumbers(messages: string): Set<number>` — every `#<digits>` in the text, as a whole number.
  - `chooseMoves(items: Item[], { from: string, repo: string, issues: Set<number> }): { move: Item[], unmatched: Item[] }` where `Item = { id: string, status: string | null, number: number | null, repo: string | null }` (`number`/`repo` null for drafts and pull requests). `move`: in `from`, an issue of `repo`, named in `issues`. `unmatched`: in `from`, an issue of `repo`, not named.
  - `resolveOption(options: {id: string, name: string}[], name: string): string` — the option id; throws `Error("No Status column named \"<name>\" on the board")` when absent.

- [ ] **Step 1: Write the failing tests** in `advance.test.mjs` (`node:test`, `node:assert/strict`, same style as `scripts/acceptance-scope/select.test.mjs`):
  - `issueNumbers('Refs #152\nfix #15, (#3). ariana126/cablan#9\n#7')` deep-equals `new Set([152, 15, 3, 9, 7])`.
  - `issueNumbers('#15')` does not have `1`; `issueNumbers('no refs')` has size 0; `issueNumbers('a#12b')` — `#12` followed by a letter does not match (size 0).
  - `chooseMoves` over items: `{id:'a', status:'Staging Freeze', number:152, repo:'ariana126/cablan'}`, `{id:'b', status:'Staging Freeze', number:160, repo:'ariana126/cablan'}`, `{id:'c', status:'Done', number:152, repo:'ariana126/cablan'}`, `{id:'d', status:'Staging Freeze', number:152, repo:'other/repo'}`, `{id:'e', status:'Staging Freeze', number:null, repo:null}`, `{id:'f', status:'Staging', number:152, repo:'ariana126/cablan'}` with `from:'Staging Freeze', repo:'ariana126/cablan', issues:new Set([152])` → `move` ids `['a']`, `unmatched` ids `['b']`.
  - `resolveOption([{id:'x', name:'Staging'}], 'Staging')` is `'x'`; `resolveOption([...], 'Staging Freeze')` throws `/No Status column named "Staging Freeze"/`.

- [ ] **Step 2: Run to verify they fail**

Run: `docker run --rm -v "$PWD":/repo -w /repo node:24-bookworm-slim node --test 'scripts/board-advance/*.test.mjs'`
Expected: FAIL — cannot find module `./advance.mjs`.

- [ ] **Step 3: Implement the three functions in `advance.mjs`.** `issueNumbers` uses `/#(\d+)(?![\w])/g`.

- [ ] **Step 4: Run to verify they pass** — same command. Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add scripts/board-advance/advance.mjs scripts/board-advance/advance.test.mjs
git commit -m "feat(deploy-board): choose the cards a deploy moves"
```

### Task 2: The board client, the CLI and the Make target

**Files:**
- Create: `scripts/board-advance/board-advance.mjs`
- Modify: `Makefile` (new targets `board-advance`, `test-board-advance`; `run-unit-tests` calls `test-board-advance`; both added to `.PHONY`)

**Interfaces:**
- Consumes: `issueNumbers`, `chooseMoves`, `resolveOption` from Task 1.
- Produces: `make board-advance SHA=<sha> FROM="<column>" TO="<column>"` with overridable `BOARD_OWNER ?= ariana126`, `BOARD_PROJECT ?= 7`, `BOARD_REPO ?= ariana126/cablan`, and `DRY_RUN=1` → `--dry-run`. Reads `GH_TOKEN` from the environment.

- [ ] **Step 1: Write `board-advance.mjs`**: `node board-advance.mjs --owner <login> --project <n> --repo <owner/name> --from <col> --to <col> [--dry-run]`, commit messages on stdin.
  - No `GH_TOKEN` → print `::warning::PROJECT_BOARD_TOKEN is not set; the board was not updated` and exit 0.
  - GraphQL via `fetch('https://api.github.com/graphql')`, `Authorization: Bearer $GH_TOKEN`. Query `user(login:$owner){ projectV2(number:$n){ id field(name:"Status"){ ... on ProjectV2SingleSelectField { id options { id name } } } items(first:100, after:$cursor){ pageInfo{hasNextPage endCursor} nodes{ id fieldValueByName(name:"Status"){ ... on ProjectV2ItemFieldSingleSelectValue { name } } content{ __typename ... on Issue { number repository { nameWithOwner } } } } } } }`, paging until `hasNextPage` is false. Map nodes to `Item` (non-`Issue` content → `number`/`repo` null). A response with `errors` throws with their messages.
  - Resolve both option ids with `resolveOption` **before** moving anything.
  - Each `move` item: mutation `updateProjectV2ItemFieldValue(input:{projectId, itemId, fieldId, value:{singleSelectOptionId}})` (skipped with `--dry-run`); print `Moved #<n> from <from> to <to>` (dry run: `Would move …`).
  - Each `unmatched` item: print `::warning::#<n> is in <from> but no commit in this deploy names it`.
  - Nothing to move → print `No card in <from> is in this deploy`.
  - Any thrown error → `::error::<message>` and exit 1.

- [ ] **Step 2: Add the Make targets**, beside the acceptance-scope block, with a comment pointing at the design doc. `board-advance` refuses an empty `SHA`, `FROM` or `TO` with a usage line, then runs `git log "$(SHA)" --format=%B | docker run --rm -i -e GH_TOKEN -v "$(CURDIR)":/repo -w /repo node:24-bookworm-slim node scripts/board-advance/board-advance.mjs …` (quote the column names; reuse `SCOPE_NODE` only if `-e GH_TOKEN` can be added cleanly — otherwise a sibling variable). `test-board-advance` runs `node --test 'scripts/board-advance/*.test.mjs'` in the same image. Both carry a `## ` comment so `make help` lists them.

- [ ] **Step 3: Verify tests are wired**

Run: `make test-board-advance && make help | grep board-advance`
Expected: tests pass; both targets listed.

- [ ] **Step 4: Verify against the real board, read-only**

Run: `GH_TOKEN=$(gh auth token) make board-advance SHA=origin/staging FROM=Staging TO=Production DRY_RUN=1`
Expected: `Would move #160` and `Would move #161` (both are in Staging and named by commits on staging today — if a commit doesn't name one, a warning for it instead is equally correct; check with `git log origin/staging --format=%B | grep -E '#16[01]'`). Nothing changes on the board.

Run: `GH_TOKEN= make board-advance SHA=HEAD FROM=Staging TO=Production` → the `::warning::` line, exit 0.
Run: `GH_TOKEN=$(gh auth token) make board-advance SHA=HEAD FROM=Nope TO=Staging DRY_RUN=1` → `::error::No Status column named "Nope" on the board`, non-zero exit.

- [ ] **Step 5: Commit**

```bash
git add scripts/board-advance/board-advance.mjs Makefile
git commit -m "feat(deploy-board): a make target that moves a deploy's cards"
```

### Task 3: Wire the deploys, document it

**Files:**
- Modify: `.github/workflows/deploy-staging.yml`, `.github/workflows/deploy.yml`, `CLAUDE.md`

**Interfaces:**
- Consumes: `make board-advance` from Task 2.

- [ ] **Step 1: Add an `update-board` job to `deploy-staging.yml`**: name `Move its cards to Staging`, `needs: [ci-passed, deploy]`, `runs-on: ubuntu-latest`, `continue-on-error: true`, `timeout-minutes: 5`. Steps: checkout at `needs.ci-passed.outputs.sha` with `fetch-depth: 0`; `make board-advance SHA=<that sha> FROM="Staging Freeze" TO=Staging` with `GH_TOKEN: ${{ secrets.PROJECT_BOARD_TOKEN }}`. A comment says why it can't use `github.token` (user-owned project) and why it can't fail the deploy.

- [ ] **Step 2: Add the same job to `deploy.yml`**: name `Move its cards to Production`, `needs: [verify-staging, deploy-backend, deploy-frontend]`, checkout at `github.sha` with `fetch-depth: 0`, `FROM="Production Freeze" TO=Production`.

- [ ] **Step 3: Lint the workflows**

Run: `docker run --rm -v "$PWD":/repo -w /repo rhysd/actionlint:latest -color`
Expected: no findings for either file (pre-existing findings elsewhere, if any, are noted, not fixed).

- [ ] **Step 4: Document** in root `CLAUDE.md`: under "Staging" a short paragraph on the `update-board` job (Freeze → Staging, which cards, never fails a deploy, re-run moves them); one line under "Production" for Production Freeze → Production; `PROJECT_BOARD_TOKEN` (Secret, a PAT of `ariana126` with project read/write) added to the configuration table; `board-advance` added to the Commands block.

- [ ] **Step 5: Commit**

```bash
git add .github/workflows/deploy-staging.yml .github/workflows/deploy.yml CLAUDE.md
git commit -m "feat(deploy-board): staging and production deploys move their cards on the board"
```

- [ ] **Step 6: Done-check.** Run the light checks locally (`make test-board-advance`, `make format` if it covers `scripts/`), then the full CI run on a `wip/deploys-update-board` branch per `CLAUDE.local.md` (the floor of `make acceptance-scope` is expected to be empty or `all`; when in doubt, full run). The first real proof is the next staging deploy: confirm its `update-board` job moved the Staging Freeze cards. Remind the owner to create the `PROJECT_BOARD_TOKEN` secret before that.
