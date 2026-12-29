# Continuous integration

What `.github/workflows/` and the Makefiles don't say themselves. The rules every session needs are in the
root `CLAUDE.md`, "Continuous integration" and "Definition of done".

Every gate is a checkout plus one root `make` target: no npm, no Node setup, no secrets, because each target
builds its own container and creates its own `.env`. A fresh runner has no layer cache, so every job builds
its image cold.

The repository is public, so anyone can open a pull request: an outside contributor's workflows wait for the
owner's approval. Every action is pinned to a commit SHA, with its version in a comment.

## The accessibility job is off

Since 2026-12-22 (`if: false` in `ci.yml`). `make lint-accessibility` still works and is still part of
`make run-guardrails`. To bring the job back:

1. In `ci.yml`, set the `accessibility` job's condition back to `if: ${{ !inputs.acceptance-only }}` and
   delete the "Temporarily disabled" comment above it.
2. Check that every route added while it was off is registered in `frontend/a11y/accessibility.spec.ts`.
3. Dispatch `ci.yml` on a branch with that change, and fix the violations that built up meanwhile. The
   `accessibility-report` artifact shows each offending element, where the log only names it.
4. Delete this section and the note in the root `CLAUDE.md`, and land it all once that run is green.

## The acceptance check runs in six shards

Design: `docs/superpowers/specs/2026-12-21-sharded-acceptance-ci-design.md`. Each shard has its own runner
and stacks, because the suite truncates the database between scenarios. The job **Run acceptance tests** is
the verdict: a cancelled or skipped shard fails it. A full run takes ~16 min now, and will take as long as
the accessibility job (24–27 min) once that is back.

## What doesn't trigger CI

`paths-ignore` skips `**/*.md`, `.claude/**`, `**/.claude/**` and `docs/maintenance/**` (a report's facts are
JSON). That is wider than "docs": it includes
`.claude/settings.json`, the executable hooks and `frontend/.claude/skills/**`, so **nothing verifies a change
to a hook**. Run a hook's own test by hand. A manual dispatch has no filter.

The branch rules require no status check. If one is ever added: GitHub reports the skipped jobs as *not run*, so a docs-only pull
request could never satisfy a required check.

A new push to a pull request, or a new promotion to `staging`, cancels the run it supersedes.

## Scoped runs

`ci-scoped.yml` checks the selected areas against the floor, then calls `ci.yml` with them. Any other trigger
runs everything. `make acceptance-scope` reads the path→area map in `scripts/acceptance-scope/areas.json`:
shared code, and any path the map doesn't know, mean the full suite. The promotion to `staging` always runs
the full suite, and is the backstop for an area a selection missed.

A scoped run must never count as a full one. Three things keep it so:

- **It can't gate a staging deploy.** `deploy-staging.yml` looks for runs of the workflow named `CI`, and a
  scoped run is recorded under `CI (scoped)`.
- **It can't cancel a full run, or be cancelled by one.** Under `workflow_call`, `github.workflow` is the
  caller's name, so the two get different concurrency groups. The caller's own group is the literal
  `ci-scoped-<ref>`. It must never use `github.workflow`, or the call would share it and cancel its caller.
- **Its summary says whether it counts as done.** A run with `paths` or `acceptance-only` is a fix loop and
  never does.

## The integration suite

`run-integration-tests` is the auditability fitness function: an aggregate's change and its audit entry
commit or roll back together (ADR 0007). Each case cleans up its own rows and nothing truncates, so it can
run before the acceptance suite against the same database.

`run-acceptance-tests` starts the frontend with `test-up`, not `up`. That is what points the browser at the
backend the suite truncates, instead of at a developer's.

## Diagnosing a failed run

**Read the raw results, not the log**: `gh run download <run-id> -p 'acceptance-results-*'`. They hold one JSON
file per scenario, with its steps and HTTP exchanges, and a screenshot of each failing UI step. They are kept
7 days; after that only a new run brings them back.

Hand a failure on by the scenario's title, its outline row and the last request and response. Never by the
log's `feature:line` alone: a line once mapped to the wrong outline row sent one scenario round three times.

## Living documentation

`living-documentation.yml` renders a run's raw results without running the suite, so neither CI nor a deploy
waits for it or fails because of it (design
`docs/superpowers/specs/2026-12-23-living-documentation-workflow-design.md`). It takes exactly one input:

```bash
gh workflow run living-documentation.yml -f run-id=<run-id>  # render any CI or CI (scoped) run, passed or failed
gh workflow run living-documentation.yml -f sha=<full sha>   # render and publish a commit deployed to staging
```

`deploy-staging.yml` dispatches the second after every deploy. The site is an artifact of **the rendering
run**, not of the CI run. The documentation of the commit on staging is at `https://<server>:18090`, behind the
login.
