# Sharded acceptance tests in CI — design

Date: 2026-12-21 · Size: small change (short design)

## Intent

A full CI run takes 48–75 min, and nearly all of that is the acceptance job: ~4 min to build and
start the stacks, then ~1,300 scenarios run one after another for ~69 min, then ~2 min to render
and upload the living documentation. Every feature loop and every promotion to staging waits on
that. The goal is to cut the wait by splitting the acceptance suite into **4 parallel parts**,
taking the run to about 25 min. At that point accessibility (~23 min) becomes the slowest job.

## Goals, non-goals, anti-goals

- **Goal:** the acceptance suite runs as 4 parallel CI jobs, each on its own runner and stacks.
- **Goal:** one `living-documentation` artifact per run, as today, rendered from all 4 parts.
- **Goal:** scoped runs (`ci-scoped.yml`, `acceptance-paths`) keep working unchanged, sharded the
  same way.
- **Non-goal:** speeding up accessibility, caching image builds, or making single scenarios faster.
- **Anti-goal:** a run that passes while one part failed, was skipped by mistake or got cancelled.
  The staging gate (`deploy-staging.yml` reads `ci.yml`'s run conclusion) must stay as strict as
  it is now.
- **Anti-goal:** CI-only logic inlined in the workflow. The Makefile stays the single source of
  truth (root `CLAUDE.md`).

## Constraint

The suite clears the database between scenarios (`acceptance-tests/support/hooks.ts`). So the parts
can't share a stack: each one needs its own runner.

## Approaches

- **A. Cucumber's built-in `--shard INDEX/TOTAL` — chosen.** Cucumber deals scenarios out round-robin,
  so the parts balance themselves as the suite grows. There is no splitting code of our own, which
  fits the "maintained package first" rule. It applies after path selection, so scoped runs shard too.
  Confirmed present in the pinned `@cucumber/cucumber` 13.2.0 (`--shard <INDEX/TOTAL>`, 1-based).
  Trade-off: a failure is reported under a numbered part, not under an area name.
- **B. Fixed groups by area.** Each part has a readable name, but bom-registration alone runs ~26 min,
  so the run can't drop below ~30 min. The groups also need hand-rebalancing, and a scoped run with two
  areas would leave most parts idle.
- **C. Feature files balanced by our own script.** Balances well, but it means writing and maintaining
  what A already provides, and the largest file (60 scenarios) becomes a floor.

## The design

- **Shard input, end to end through Make.** acceptance-tests `make run` takes an optional
  `ACCEPTANCE_SHARD` (e.g. `2/4`) and passes `--shard 2/4` to cucumber. It combines with
  `ACCEPTANCE_PATHS` and the `selected` profile. The root `run-acceptance-tests` forwards it.
  Empty means no sharding, so local runs and `run-guardrails` behave exactly as today.
- **`ci.yml`, the shard jobs.** One matrix job, `shard: [1, 2, 3, 4]`, `fail-fast: false` (so one
  failing part doesn't hide the others' failures). It keeps today's acceptance steps: validate the
  paths, then `make run-acceptance-tests` with `ACCEPTANCE_SHARD=${{ matrix.shard }}/4`. Each part
  then uploads its raw Serenity output (`acceptance-tests/target/site/serenity`, with the failure
  screenshots) as `acceptance-results-<n>`, `if: always()`, with short retention. The job keeps
  today's `if: !inputs.skip-acceptance`. The shard is validated the way the paths are, since it
  reaches a shell through Make.
- **`ci.yml`, the merge job.** It needs the shard jobs and runs `if: always()` unless acceptance was
  skipped. It downloads all `acceptance-results-*` into `acceptance-tests/target/site/serenity`,
  renders through the existing `make render-living-documentation` (bringing up only the
  acceptance-tests container it needs) and uploads the single `living-documentation` artifact, as
  today.
- **`ci.yml`, the verdict.** A final job keeps the name **Run acceptance tests**. It fails unless every
  shard job succeeded. It treats cancelled or skipped as failure, except when acceptance was
  deliberately skipped (`skip-acceptance`). That keeps one clear pass/fail line per run, and the run's
  conclusion stays what the staging gate reads.
- **Docs.** Update the root `CLAUDE.md` (CI section: ten checks, the acceptance job now being 4 parts
  plus merge and verdict; the living documentation's origin) and acceptance-tests' `CLAUDE.md` for
  `ACCEPTANCE_SHARD`. Also fix `CLAUDE.local.md`'s "~15 min" to the measured figure.

## Ownership

- `acceptance-tests/Makefile` and its `CLAUDE.md`: **qa-engineer**.
- `.github/workflows/ci.yml`, the root `Makefile` and the root docs: the orchestrator.

## Left to the builder

- Exact job names and ids for the shard and merge jobs, and the artifacts' retention days.
- Whether the merge and verdict jobs are one job or two. Keep the verdict independent of a rendering
  failure: today rendering is `continue-on-error`, and a render problem must not fail the run.
- How the merge job brings up the acceptance-tests container without the backend and frontend stacks.

## Verification

A dispatched full `ci.yml` run on a `wip/*` branch is green. Its 4 parts each report about a quarter
of the scenarios, and their totals add up to today's. The single `living-documentation` artifact
opens with every area present. One scoped run (`ci-scoped.yml` with a couple of areas) is also green.
Record the new wall time.

## Outcome (2026-12-21)

Landed in `886edf9`, as designed, with two deviations: `actions/download-artifact@v8` (the current
release) rather than v7, and the merge and verdict as two jobs, **Render living documentation** and
**Run acceptance tests**, so a render failure never touches the verdict.

- **Time.** A full run takes ~22 min, down from 48–75. The four shards ran 349 scenarios each and
  finished in 13–17 min, setup included; accessibility (~22 min) is now the slowest job. The final
  green run is [50783807164](https://github.com/ariana126/cablan/actions/runs/50783807164); its
  living documentation holds all ten areas, 691 passing and 108 pending.
- **A race the old order hid.** The first full run failed in two shards on registring-bom's
  table-driven daily BOM registrations (run 50772313818). The daily BOM form's answer poll read "the
  order number field is not visible" as "the dialog closed"; with several weight lines that field
  scrolls out of the dialog, so the poll returned in 8–18 ms, before the save, and the next `GET boms`
  missed the daily BOM. The serial run had the same race and was lucky. The poll now waits for the
  field to be gone from the page (`is-gone.ts#hasVanished`), and acceptance-tests' `CLAUDE.md` states
  the rule. About eight other answer polls still judge "closed" by visibility; their fields don't
  scroll away, so they were left, and are the first place to look if one turns flaky.
- **Scoped runs.** A `paths` fix-loop run on `specs/home specs/finance` shard as expected (34–35
  scenarios a shard, one merged artifact). A scoped `areas` run can't verify a change to `ci.yml` or
  the Makefiles itself, since those put the floor at `all`.
- **Next, if CI should be faster still:** shard accessibility the same way, and cache image builds
  between runs; each shard spends ~4 min building and starting stacks, which caps what more shards buy.
