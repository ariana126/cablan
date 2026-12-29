# Maintenance findings commands: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** `make maintenance-findings` and `make maintenance-dismiss ID=<id>`, for Cablan Director.

**Spec:** `docs/superpowers/specs/2026-12-29-maintenance-findings-commands-design.md`

## Global Constraints

- Node built-ins only, in `node:24-bookworm-slim`, which has no git. Git runs on the host.
- Never dismiss a real finding. Never push anything: tests use temporary repositories with a local bare remote.
- Follow the style of `scripts/maintenance/`: pure modules with a test beside each, comments that give reasons.
- Every ID matches `^[A-Za-z0-9][A-Za-z0-9._-]*$`. This pattern lives in one place on the Node side.

## Review Focus

Each has a test in task 1.

- `ID='$(shell touch x)'`, quotes, semicolons, backticks, a line break: nothing runs, nothing changes.
- `main` moves between the commit and the push, also by the same dismissal.
- A push that fails for good: the worktree is clean and where it was.
- An ID that is the start of another one, or stands at the end of a sentence.
- A row that is dismissed or gone while the script's facts still list the item.

### Task 1: The two commands

**Files:**
- Create in `scripts/maintenance/`: `report.mjs`, `list.mjs`, `run-findings.mjs`, `dismiss.sh`, `dismiss.test.sh`, and `.test.mjs` for the first two.
- Modify there: `check.mjs`, `run-check.mjs` if needed, `findings.mjs`, `facts.mjs`, `round.mjs`, and their tests. Modify `Makefile`.

**Shared parts**
- `findings.mjs` exports the ID pattern, and `parseFindings` refuses a row whose ID doesn't match it.
- `itemId` in `facts.mjs` keeps ASCII letters and digits only, so that every script's ID matches. No existing ID changes: check it against both real facts files.
- `round.mjs`: the rounds of a list of names in order, which `newestRound` then uses.
- `report.mjs`: `needsYou()` moves here from `check.mjs`, and also returns each item's Markdown, dedented and without its number. `check.mjs` keeps its behaviour and messages. Also here: which of a set of known IDs a text names, in the order of the text; and the IDs that look like one but aren't known.
  - A known ID counts where no character of an ID touches it, except a full stop that ends a sentence.
  - An unknown ID is a word in backticks that starts with the name of a check and `-`, and isn't itself the name of a check. The names are the keys of the facts' `checks`, and `sessions`, `security`, `performance`, `code-quality`, `docs`, `disk`, `explored`.
- `check.mjs` refuses unknown IDs under "Needs you", naming them.

**Listing.** `list.mjs` is pure. It gives the spec's object from the reports' names, the newest report's text, its facts and the rows of `findings.md`. Items of a check that wasn't checked count too, from its `lastItems`. A script's `firstReport` is the oldest report that names it. `run-findings.mjs` reads the files and prints. With reports but no `findings.md` it fails.

**Dismissing.** A pure function takes the rows, the newest facts and the reports, and returns the rows with the finding dismissed, or says that it already was. An ID that neither has is refused. An item in the facts that no report names gets the newest round as its first report. `run-findings.mjs --dismiss` takes the ID from the environment variable `ID` and writes `findings.md` only if something changed.

`dismiss.sh`, run by the make target:
1. Check `$ID` against the pattern, before anything else.
2. Refuse when `git status --porcelain --untracked-files=normal` prints anything or fails, or when a branch is checked out.
3. Fetch `main` from `origin`. Refuse when HEAD isn't an ancestor of `origin/main`.
4. Up to 5 times: check out `origin/main` detached, without force; run `run-findings.mjs --dismiss`; if it changed nothing, the finding is dismissed on `origin/main`: exit 0. Else run `collect.mjs --start`, commit that file alone, push `HEAD:refs/heads/main`, exit 0 if that worked. Else fetch again. If `origin/main` is still the commit that this attempt was built on, `main` didn't move: fail with git's message.
5. On any failure or signal after step 2, undo the change to `findings.md` and check out the first HEAD again. Never touch a worktree that step 2 refused.
- Every git and docker call that could hang has a limit, `GIT_TERMINAL_PROMPT=0`, and no new attempt starts so late that the whole could pass 170 seconds.
- Put the script in a function that is called on its last line, as the checkout may replace the file while it runs.

**Makefile.** `maintenance-findings` and `maintenance-dismiss`, with `## ` comments and in `.PHONY`. For the ID, near the top, tried with make 4.4.1:

```make
ifeq ($(origin ID),command line)
export override ID := $(value ID)
endif
```

The recipe never contains `$(ID)`: the script reads the environment. `test-maintenance` runs `dismiss.test.sh` on the host after the Node tests.

**`dismiss.test.sh`.** Copies the Makefile and `scripts/maintenance` into a temporary repository with a bare remote beside it, and calls the real make target there. It unsets `GIT_DIR` and the like, `MAKEFLAGS` and `ID`, ignores the user's git configuration, and checks that `origin` is the local one before each run. A `pre-push` hook in the temporary repository moves `main` to test the race.

- [ ] Write the failing tests, see them fail, implement, see `make test-maintenance` pass.
- [ ] Run `make --silent --no-print-directory maintenance-findings` on the real files. Put its output in the report. Commit.

### Task 2: The documents (main session)

- [ ] The skill's "Dismissing", the design of the maintenance report (Saturday, the two commands).
