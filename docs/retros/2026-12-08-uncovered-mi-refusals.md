# Retro — uncovered MI / standard BOM refusals (issue #146)

| Field | Value |
| --- | --- |
| Date | 2026-12-08, about 03:40 → 04:46 (+03:30), about 1 h |
| Invoked as | `/develop-feature acceptance-tests/specs/bom-registration/registring-mi.feature --auto --retro Every commit message must contain "Refs #146" and none may use closing keywords.` (then the same for `registring-standard-bom.feature`) |
| Mode | Auto |
| Orchestrator model | Opus 5.5 (`claude-opus-5-5`) |
| Subagent models | qa-engineer: inherited (no `model:` frontmatter, no override); backend-engineer, frontend-engineer: not dispatched |
| Claude Code | 2.1.339 |
| Branch / commit | `worktree-auto-issue-146-4c345c31`; this run's test commit |
| Feature | `registring-mi.feature` (5 new examples) and `registring-standard-bom.feature` (1 new outline, 2 rows) |
| Supersedes | — |

## Shape of the run

- The issue's Gherkin documents three refusals the backend already raised and the frontend already
  rendered. Step 1 established this from `backend/src/modules/manufacturing-instructions/CLAUDE.md`
  and a grep of the frontend's `server-errors.ts`, so the slice was **QA only**.
- Steps 3 and 4 (backend), step 5 (frontend) and the book review were skipped: there was no product
  code to write or review.
- One QA dispatch covered **both** feature files, though the issue asked for one `/develop-feature`
  per file. Two dispatches and two CI rounds would have tested the same untouched product twice. The
  second invocation had nothing left to do, because the first CI run had already verified it.
- There is no `feat` commit. The change is tests only, so it went in as `test(bom-registration): …`.
  The retro follows in its own docs commit, because the test commit was pushed to the wip branch for
  CI before the retro could be written.

## Where the step-1 plan was wrong

- The plan hedged: *"If the MI form's pickers exclude an already chosen component/material, the
  duplicate cannot be entered through the browser."* In fact the pickers offer the full catalog on
  every row, so the three duplicate attempts went through the browser as planned.
- The plan said the double replacement *"may need `standardWeights` — send none; verify"*. QA
  confirmed that none are needed: a replacement adds no line.

Nothing else diverged.

## Guardrails

- Round 1: CI run 47954630884 on `wip/issue-146` passed all ten checks. This was the first pass.
- The first `gh run watch` exited at once with a 404, because the run was still queued. A second
  watch worked.

## Friction

- **The worktree guard refused compound shell commands.** These were a `cd` into a computed path,
  and `make … ; git status` in one line. Each one had to be split into separate calls ("How this
  works" has no note on this).
- **"One run per feature file" against a cross-file issue.** "Arguments and modes" assumes one
  feature per run, but this issue spanned two files with one shared design.

## Cost

| Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
| --- | --- | --- | --- | --- | --- |
| qa-engineer | 1 | 0 | 62 | 205,379 | 12.4 min |
| backend-engineer | 0 | 0 | — | — | — |
| frontend-engineer | 0 | 0 | — | — | — |
| orchestrator (steps 1, 7, 8) | — | — | about 25 | — | — |
| guardrails (step 6) | — | — | 5 | — | about 15 min CI, plus about 10 min of local `fix-violations` |
| book reviewer (step 3) | 0 | 0 | — | — | — |

QA dominated. The largest avoidable cost was the local `make fix-violations` (about 10 min, no
change), run on a diff that touched only `acceptance-tests/`.

## Suggested improvements

1. **When the diff touches one project, scope the step-6 fix-ups to it.** This run's
   `make fix-violations` took about 10 minutes across three projects and changed nothing; the diff
   touched only `acceptance-tests/`. Add to step 6, first bullet:
   "If only `acceptance-tests/` changed, run `make -C acceptance-tests fix-lint` instead of the
   root `make fix-violations`. CI's full run still covers the rest."
2. **Allow one run for one issue that spans several feature files.** This issue had one design
   across two files, and one QA dispatch handled both. Add to "Arguments and modes":
   "Several `.feature` paths may be given; they share one design, one plan, one QA dispatch and one
   guardrails round."
