---
schema: 1
feature: upgrade-angular-22
spec: docs/superpowers/specs/2026-12-29-upgrade-angular-22-design.md
plan: docs/superpowers/plans/2026-12-29-upgrade-angular-22.md
issues: [197]
branches: ["wip/197-upgrade-angular-22","director/197-4ed4a380"]
outcome: landed
started: 2026-12-29T14:04:54.601Z
ended: 2026-12-29T19:28:05.196Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":23,"input_tokens":103,"output_tokens":28204,"cache_read_tokens":6669623,"cache_write_tokens":331608}
  frontend-engineer: {"dispatches":2,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":274,"input_tokens":282,"output_tokens":129193,"cache_read_tokens":19473112,"cache_write_tokens":4318311}
  general-purpose: {"dispatches":2,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":3,"input_tokens":30,"output_tokens":19553,"cache_read_tokens":1244947,"cache_write_tokens":271361}
ci:
  - {"run":52588716610,"workflow":"CI","result":"cancelled","minutes":5}
  - {"run":52588772745,"workflow":"CI","result":"failure","minutes":23}
  - {"run":52593092905,"workflow":"CI","result":"success","minutes":18}
fix_rounds: 3
---

# Run: upgrade-angular-22

## Lessons

- The plan foresaw a budget breach only as "stop and report". `frontend/src/app/core/CLAUDE.md` already had the remedy, a
  provider beside the component, so a design that names a stop condition should also look for the known way out.
- The plan's calendar test formatted with a literal `HH:mm`, so it couldn't fail if the app's own formats were no longer
  applied. A pinning test takes its input from where the app does. The review caught this.
- Screenshots of an old and a new version prove something only when the clock, motion and raster are fixed and two runs
  of the old version are byte-identical. Then every later difference is real: here, the drawer's spacing.
- Compile errors and specs don't show a framework's changed defaults. Both behaviour changes were in signal forms with
  a control's own validators; a next major should start from a list of such changes.
- CI caught what the reviews couldn't: another design's planned scenarios had landed without their area in
  `scripts/acceptance-scope/areas.json`, so `run-unit-tests` was red on `main`. The design checklist could name that file.
- A build session with its own image tag and ports left the other sessions on Angular 21 undisturbed.

## Notes from the tasks

- Budget breach: "bundle initial exceeded maximum budget. Budget 1.00 MB was not met by 5.38 kB". Material 22's paginator
  imports signal forms, and `app.config.ts` provided its Persian labels app-wide. The labels moved beside each of the
  14 paginators, with an ESLint rule against a miss. The initial bundle fell from 931.23 kB to 844.83 kB.
- "Angular 22's `[formField]` passes a control's own NG_VALIDATORS on as errors, first and without a message": a closed
  day showed an empty error in finance dialogs, and a refused save couldn't be sent again in the deliveries dialog.
  Fixed in `app-jalali-datetime-field` and `submitOrRetry`.
- Material 22 applies the drawer's icon spacing in right-to-left, which 21 ignored. The stylesheet now states what 21
  rendered, so all 14 screenshots are byte-identical.
- Two `lint-accessibility` cases failed on 21 as well (17 of 30 repeats). Their helpers now wait: 32 of 32.
- "The brief expected about 34 vulnerable packages at the start; npm reported 76." After: 0.
- `ng update` refused core and cli without angular-eslint, so they went together.
- `CLAUDE.md` files changed: `frontend/`, `frontend/src/app/core/`, `frontend/src/app/ui/`; also the design-system skill.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-29-upgrade-angular-22.md
Branch: wip/197-upgrade-angular-22, base cb0fa466. Stacks: /home/ariana/.claude/jobs/8c9d8909/tmp/stack/*.env.sh
## Preflight
| Pair/task | Found |
|---|---|
| T1 -> T2 | T2 consumes T1's spec and screenshots; same pages/user/data. Consistent. |
| T1 | spec code vs. files: consistent; expectations may be adjusted to what 21 prints. |
| T2 | Step 7 'make frontend/build' would replace the shared image other sessions use. See ruling 1. |
Ruling: own image tag cablan-frontend-dev-i197 via an uncommitted Compose override, not the shared tag — other sessions run checks on Angular 21 now — cost if wrong: the shared image is rebuilt by the next 'make frontend/build' from main anyway.
Ruling: screenshots live in /home/ariana/.claude/jobs/8c9d8909/tmp/angular22-{before,after} instead of /tmp — parallel jobs share /tmp — no cost.
Ruling: own stacks publish on loopback/docker bridge only, ports 4597/3597/5597 — vite advisory is about exposed dev servers — no cost.
Task 1: implemented (04812d4c, rebased onto 5b625711); review dispatched. Concern: HH:mm literal per plan. Shots byte-stable; after-shots before 20:30Z.
Ruling: Task 1 rebased onto moved main before Task 2 — main changed frontend/docker-compose.yml — no cost.
Ruling: Task 2 also updates the version in the design-system skill and orval comment — stale text otherwise — no cost.
Task 1 review: 1 Important (plan-mandated): spec must use the registered formats. Fix round 1: resumed implementer, on an Angular 21 export in /home/ariana/.claude/jobs/8c9d8909/tmp/ng21; apply after Task 2 commits (commit is now c7ed62ce).
Task 1 fix round 1: done on 21 (5/5, mutation-checked), spec waits in ng21 export until Task 2 commits
Task 1 fix committed (e5d6fe50); re-review together with Task 2's review.
Task 2: BLOCKED report on initial bundle 5.38 kB over 1 MB.
Ruling: provide PersianPaginatorIntl beside each paginator, not app-wide, guarded by an ESLint rule — follows PersianDatepickerIntl's precedent, no budget raised, no behaviour change, so no decision for people is left — cost if wrong: a paginator with English labels (lint-guarded).
Ruling: pin date-fns-jalali exactly at 4.1.0-0 — caret resolves to 4.4.0, which the adapter's peers exclude — cost: updates by hand.
Ruling: keep withXhr() — preserves today's request backend — cost: ~4 kB.
Ruling: datepicker field shows the first error with a message (Angular 22 reports Material's own validators) — keeps the shown errors as before.
Task 2: committed 3ba84c80 (DONE_WITH_CONCERNS). Before review: undo drawer shift, deflake 2 a11y cases.
Ruling: drawer spacing restored to 16/32px so it looks as on 21 — agreed "pages look as before" — cost: the tidier 12px spacing Material 22 would give; offered as a business note.
Ruling: deflake the two a11y tests that also fail on 21 (waits only, no assertion loosened) — the goal says lint-accessibility passes — cost: small extra test diff, own commit.
Task 2 finished: 3 commits; branch rebased on origin/main, .mcp.json committed.
Ruling: one review on the most capable model covers Task 1's fix, Task 2 and the whole branch — the branch is nearly all Task 2, two reviews would read the same diff — cost: one seat fewer.
minor (deferred): waitForRenderToSettle can return while main is empty (pre-existing) — follow-up issue.
Final review: code sound, ready with fixes; no Critical/Important in code. Fix wave: stale comment, submit-or-retry spec cases. Open: full a11y audit + full CI.
Ruling: the squash message drops 421e878c's "visible change" paragraph — undone by d87a7312.
minor (deferred): Angular 22's supported-browser baseline not compared with office browsers.
Ruling: added shift-scheduling to scripts/acceptance-scope/areas.json — 0fd817c5 (#198's design) left main red without it — cost: possible trivial conflict with #198's build.
CI green on 1cc5f6e4: run 52593092905 (52588772745 failed only on main's scope map).
