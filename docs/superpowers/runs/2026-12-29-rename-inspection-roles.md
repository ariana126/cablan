---
schema: 1
feature: rename-inspection-roles
spec: docs/superpowers/specs/2026-12-29-rename-inspection-roles-design.md
plan: docs/superpowers/plans/2026-12-29-rename-inspection-roles.md
issues: [200]
branches: ["wip/200-rename-inspection-roles"]
outcome: landed
started: 2026-12-30T07:55:16.665Z
ended: 2026-12-30T08:34:31.108Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":20,"input_tokens":42,"output_tokens":8520,"cache_read_tokens":1707333,"cache_write_tokens":51063}
  frontend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":11,"input_tokens":34,"output_tokens":8699,"cache_read_tokens":1048014,"cache_write_tokens":93257}
  general-purpose: {"dispatches":3,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":2,"input_tokens":30,"output_tokens":12384,"cache_read_tokens":743394,"cache_write_tokens":250307}
  qa-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":7,"input_tokens":28,"output_tokens":10153,"cache_read_tokens":1146563,"cache_write_tokens":117780}
ci:
  - {"run":52709967629,"workflow":"CI","result":"success","minutes":19}
fix_rounds: 0
---

# Run: rename-inspection-roles

## Lessons

- The spec listed both the phrases to change and the similar ones to keep. The rewording of 21 features needed no fix
  round, and counting the kept phrases before and after proved it. Do the same for the next rename.
- The spec missed one text a person reads that uses the old word loosely, «در انتظار بررسی مدیریت است». A rename's design
  should grep the product's own text as well as the features.
- The plan had two steps run the acceptance suite, which this machine refuses. Plans should name CI for that.

## Notes from the tasks

- Existing approved feature text was reworded, wording only, in 21 features besides `registring-user.feature`, as agreed
  on the card. No step pattern changed.
- Beyond the plan: `docs/audit-log-events.md` lists the role labels, so it got the new names, and `role-labels.spec.ts`
  pins both labels directly.
- «در انتظار بررسی مدیریت است» (`bom-preview-dialog.ts`) stays: any of three roles may review. The spec's list of
  phrases that stay doesn't name it.
- The suite wasn't run red here: heavy checks run only on CI. `asSystemRole` was called directly instead.
- `CLAUDE.md` files changed: none needed.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-29-rename-inspection-roles.md
Branch: wip/200-rename-inspection-roles, base 0c07e1c0
| Scan | Finding |
|---|---|
| T1 × T2 | no shared file; share only the two label strings, identical in both |
| T1 itself | Steps 2 and 6 run the suite, which refuses on this machine -> CI |
| T2 itself | consistent; the 375px look needs a browser and a stack |
Ruling: T1 steps 2/6 are not run locally; the full CI run is the green evidence, red is by reasoning (asSystemRole throws on unknown names) — machine policy — cost: a late failure costs one CI round
Ruling: the 375px look is skipped — both new labels are shorter than «بازرس کنترل کیفیت», which already fits, and menus are not touched — cost: a cosmetic slip
Task 1: complete (commits 0c07e1c..4d2fa1b, review clean)
Ruling: docs/audit-log-events.md follows the new names, beyond the plan — it lists the role labels the audit log shows — cost: none
Ruling: «در انتظار بررسی مدیریت است» in bom-preview-dialog.ts stays — it means whoever reviews (three roles), spec changes only ROLE_LABELS — cost: one line of UI text
Task 2: complete (commits 4d2fa1b..720e54d, review clean)
minor (deferred): old comments that omit مدیر کارخانه in role lists — predate the branch
Final review: clean, ready to land
