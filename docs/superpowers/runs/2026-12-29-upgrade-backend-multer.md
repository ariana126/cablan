---
schema: 1
feature: upgrade-backend-multer
spec: docs/superpowers/specs/2026-12-29-upgrade-backend-multer-design.md
plan: docs/superpowers/plans/2026-12-29-upgrade-backend-multer.md
issues: [195]
branches: ["wip/195-upgrade-backend-multer","wip/195-upgrade-backend-multer-2"]
outcome: landed
started: 2026-12-29T15:57:40.692Z
ended: 2026-12-29T20:03:37.717Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":12,"input_tokens":86,"output_tokens":18418,"cache_read_tokens":6767480,"cache_write_tokens":206038}
  backend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":84,"input_tokens":102,"output_tokens":34520,"cache_read_tokens":4007727,"cache_write_tokens":714198}
  general-purpose: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":4,"input_tokens":22,"output_tokens":9820,"cache_read_tokens":775669,"cache_write_tokens":256074}
ci:
  - {"run":52595747153,"workflow":"CI","result":"failure","minutes":19}
  - {"run":52599563763,"workflow":"CI","result":"success","minutes":18}
fix_rounds: 1
---

# Run: upgrade-backend-multer

## Lessons

- The spec took "a clean `npm audit`" for "the hole is closed". Two of the advisories are closed only by the new version
  together with a setting. A plan for a security upgrade should read each advisory's "Patches" text, not only its
  version. The maintenance report has the same blind spot: it can't see a setting that is missing.
- The plan's test sent half of the attack and passed on the vulnerable version. A test that passes before the fix is a
  sign that it doesn't test the fix. The agents and the main session accepted that; only the review reproduced it.
- An agent chained several container runs in one command without limits, and a hang cost two hours. Run them one by one,
  each with a `timeout` inside the container.
- The first CI run failed on something `main` had brought: planned scenarios of a new area landed without their line in
  `scripts/acceptance-scope/areas.json`. Whoever lands scenarios in a new area should run `make test-acceptance-scope`.

## Notes from the tasks

- Departure from the plan: both import controllers changed. The upgrade alone leaves GHSA-535w-7cp7-47q4 open, so the
  three upload routes share `UPLOAD_LIMITS`, which refuses a bracketed form field name with a 400. The design was amended.
- RED for the attack on 2.5.0 with only `fileSize` set: "refuses a bracketed field name with 400, and keeps answering
  (4768 ms)", timed out. With the limits it takes 13 ms.
- Packages moved: `@nestjs/platform-express` 11.1.28 to 11.2.16 and `multer` 2.2.0 to 2.5.0. `concat-stream` and
  `typedarray` are gone; no other pin moved. The `overrides` fallback wasn't needed.
- Small changes that the new version brings: a file of exactly 5 MB is accepted, as documented, and a request may hold
  at most 1000 parts.
- `npm audit --omit=dev` still lists 11 findings in other packages, two of them critical (`proxy-addr`, `cross-spawn`).
- One command of the implementer hung for two hours and got the session stopped. It chained four container runs with no
  time limit; each part finishes in about a minute alone. The cause is unknown.
- `CLAUDE.md` files changed: `backend/src/framework/CLAUDE.md`, one line: every upload interceptor takes `UPLOAD_LIMITS`.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-29-upgrade-backend-multer.md
Branch wip/195-upgrade-backend-multer, base 995bcdcf9cc75527f955717ac22aca60ed45a458
Preflight: one task, so no pairs. Task 1 against itself: consistent; its "below 500" for the huge array index is unmeasured (the same guess was wrong in the body-parser plan).
Ruling: jest/npm run in throwaway containers, not `make backend/up` + `sh` — other stacks run on this machine — costs nothing, CI runs the same specs.
Ruling: if the huge-index request answers 500 on both versions, assert `not.toBe(201)`-style liveness instead of below 500; if only on the new version, stop — the spec asks for an answer below 500, so this departs from its letter to keep behaviour unchanged — costs a one-line edit if wrong.
Session stopped after 2h without output: implementer a40fde3e8d86ebf15's chained command at 17:08 (jest on new version + probe + npm view + npm audit) hung. Told it to run each part alone with a limit. Lock already at platform-express 11.2.16 / multer 2.5.0, spec file written, uncommitted.
Task 1 committed 9e6390d3. multer 2.5.0 did not hang in bounded runs; huge index: 201 on both, array length 1000000000 -> 1.
Ruling: one review serves as both task review and whole-branch review — one task, identical diff — costs a second look if wrong.
Correction to the report: the command that stalled (17:08) was an earlier one than the report describes. It chained jest on two specs, the probe, `npm view` WITHOUT --network host, and an `npm audit` of the old lock, none limited. Which part stalled is unknown; jest and the probe finish in seconds when bounded.
Review (afd7c7d0b648fa03e): Needs fixes. Important 1: GHSA-535w-7cp7-47q4 still works on 2.5.0 unless limits.fieldArrayIndexLimit is set (advisory says so; reproduced by the controller: `a[99999999]` + `a[b]` blocks 4.8 s, with the limit 400 in 14 ms). 2: the test misses the attack. 3: commit message untrue. Minor: fieldNestingDepth (GHSA-72gw-mp4g-v24j) is opt-in too.
Ruling: set both limits on the three upload routes, against the spec's anti-goal "changing either import controller, its limits" and the plan's file list — the spec's intent is to close these holes, the upgrade alone doesn't, no route reads a form field, and the OpenAPI spec stays the same — costs a one-constant revert if wrong. Spec amended.
Earlier ruling corrected: "a different answer is the fix itself" was wrong; Nest's closeArrayGaps shrinks the array after multer built it.
Fix round 1: 8f438f37 on 47f4be0e (spec). RED 4768 ms without limits, GREEN 4/4. Scoped re-review sent to afd7c7d0b648fa03e.
Re-review: all fixed, ready to merge. Task 1: complete (995bcdcf..HEAD). Minor taken: design bullet aligned; exactly 5 MB accepted and 1000-part cap go in the commit body.
CI 52595747153: only 'Run unit tests' failed, on the acceptance-scope map missing shift-scheduling: main's own fault at 24c91216, fixed there by 9cc9b8ae. Rebased on cb3acd97, new branch wip/195-upgrade-backend-multer-2, full run again.
