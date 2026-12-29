---
schema: 1
feature: dev-server-loopback-only
spec: docs/superpowers/specs/2026-12-29-dev-server-loopback-only-design.md
plan: docs/superpowers/plans/2026-12-29-dev-server-loopback-only.md
issues: [196]
branches: ["wip/196-dev-server-loopback-only","director/196-71cf1f02"]
outcome: landed
started: 2026-12-29T14:04:09.556Z
ended: 2026-12-29T15:14:32.658Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":7,"input_tokens":46,"output_tokens":11066,"cache_read_tokens":1707676,"cache_write_tokens":90478}
  frontend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":12,"input_tokens":20,"output_tokens":5567,"cache_read_tokens":402284,"cache_write_tokens":46667}
  general-purpose: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":1,"input_tokens":8,"output_tokens":3455,"cache_read_tokens":172467,"cache_write_tokens":69424}
ci:
  - {"run":52546137851,"workflow":"CI","result":"success","minutes":20}
fix_rounds: 0
---

# Run: dev-server-loopback-only

## Lessons

- The plan's first step read files outside the repo that a build session may not open, so the build stopped before it
  began. Such a check belongs in the design, with its result written in the spec.
- The plan said CI covers `lint-accessibility` where it refuses locally. That CI job is off, so a plan that relies on
  it must say to run it locally with `CABLAN_HEAVY_CHECKS_IN_CI=` (docs/ci.md).
- A throwaway stack in a worktree should also have its own image tag: `up --build` otherwise replaces the
  `cablan-frontend-dev` image that other sessions are using. An override file with `image:` is enough.
- CI caught nothing that the review had missed.

## Notes from the tasks

- Step 0 couldn't be done by the session: a hook refuses `~/server-setup`. It asked through the director, and the
  technical person ran the two commands.
- "`lint-accessibility` is unverified, and CI will not cover it either: its accessibility job is currently off,
  despite the plan saying CI covers it." The main session therefore ran it locally,
  but only half: it was stopped at 333 of 665 checks because the machine ran out of memory. 332 passed; the one that
  timed out passed when run again alone. That shows the audit still reaches the server, which is what the plan asked.
- "The first start on the unchanged file failed `--wait` as unhealthy (slow cold start)", so the agent restarted it
  and waited for it to serve before taking the "before" result.
- `CLAUDE.md` files changed: none needed; the comment in the Compose file carries the reason.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-29-dev-server-loopback-only.md
Step 0: passed. The owner's guard refuses ~/server-setup to this session; the technical person supplied the grep output: gateway nginx has `proxy_pass http://127.0.0.1:4200` for :14200.
Preflight:
| Row | Finding |
| Task 1 alone (no pairs) | consistent; stack name differs from the director's rule |
Ruling: throwaway stack is `cablan-frontend-i196`, not `cablan-frontend-loopback` — director's naming rule — costs nothing
Ruling: throwaway stack uses its own image tag through an override file outside the repo — another session (i197) shares `cablan-frontend-dev` — costs one extra image, removed afterwards
BASE: cb0fa4668dc6eed0facb876c1271d02d8684f124
Task 1: implementer a5699c8f1fca4d689, commit 4ed25e15
Ruling: one reviewer does both the task review and the whole-branch review — the branch is a single one-line commit, so both would read the same diff — costs a second opinion
Ruling: accessibility is run locally with the guard overridden, as the machine's instructions allow — CI's job is off, the plan assumed CI covers it — costs disk and time only
Task 1: complete (cb0fa466..4ed25e15, review clean; also the whole-branch review: ready to land)
