---
schema: 1
feature: classify-starred-product
spec: docs/superpowers/specs/2026-12-31-classify-starred-product-design.md
plan: docs/superpowers/plans/2026-12-31-classify-starred-product.md
issues: [205]
branches: ["wip/205-classify-starred-product","director/205-b19e416a"]
outcome: landed
started: 2026-12-31T06:44:37.194Z
ended: 2026-12-31T08:32:15.155Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":19,"input_tokens":109,"output_tokens":21503,"cache_read_tokens":5635395,"cache_write_tokens":156307}
  backend-engineer: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":48,"input_tokens":48,"output_tokens":35707,"cache_read_tokens":3687015,"cache_write_tokens":881780}
  frontend-engineer: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":33,"input_tokens":68,"output_tokens":42314,"cache_read_tokens":6982511,"cache_write_tokens":304431}
  general-purpose: {"dispatches":6,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":7,"input_tokens":88,"output_tokens":45832,"cache_read_tokens":3847616,"cache_write_tokens":846766}
  qa-engineer: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":21,"input_tokens":40,"output_tokens":26935,"cache_read_tokens":3841900,"cache_write_tokens":536741}
ci:
  - {"run":52929392700,"workflow":"CI","result":"success","minutes":19}
fix_rounds: 1
---

# Run: classify-starred-product

## Lessons

- CI was green on the first run, so the reviews caught what there was. The one fix round was logic copied from
  registration into classification. When a plan says "as X does" about a rule that must stay the same, name the shared
  service to extract.
- The spec said "as the existing correction confirmation does" about naming the old and new full name, but that dialog
  never did. Check such a claim against the file while designing.
- The spec says a classified product loses its star, but nothing refuses a typed name that ends in ` *`. A promise like
  that needs its refusal, or a line that says it isn't one.
- A new screen state needs its accessibility stub in the plan: no task listed `a11y/accessibility.spec.ts`, so the
  dialog itself isn't in that gate.
- QA, backend and frontend touch separate projects, so the next task ran while the last was under review.

## Notes from the tasks

- Task 1: the attempts send `applyToRelatedRecords: true` for every role, so an in-use refusal proves the role rule.
- Task 2: `make generate-swagger` failed on a stale Prisma client in the shared image `cablan-backend-dev`; the spec was
  regenerated in a throwaway container after `npx prisma generate`.
- Task 2, beyond the plan: registration and classification share `ProductClassifications.classifiedProduct()` and the base
  `ClassifiedProductDto`. The review asked for it, so that the two can't drift apart.
- Task 4, beyond the plan: `CorrectionConfirmation.save` takes an optional `change` line, since the existing confirmation
  didn't name the old and new full name. The audit's `naming` line got its missing Persian label, and the edit form's
  notice for a starred product now names «طبقه‌بندی محصول».
- Task 4: the badge in the audit log is `update`, as `ACTION_KINDS` has no `edit`.
- Task 4: the route's 404 `entity-not-found` can also mean a chosen value; the dialog tells them apart by `entityId`.
- A typed manual name that ends in ` *` is accepted, as in registration and edit.
- Documentation changed: `docs/record-dependency-exceptions.md`, the backend's `products/CLAUDE.md`, and the frontend's
  `core/` and `features/products/` `CLAUDE.md`.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-31-classify-starred-product.md
Branch: wip/205-classify-starred-product. BASE a3981446.

## Preflight
| Pair / task | Checked | Found |
|---|---|---|
| T1-T2 | route, body, problem types, audit action used by QA vs. produced by backend | agree |
| T1-T4 | button, dialog labels, naming radios; confirmation left open for decline step | agree |
| T2-T3-T4 | ClassifyProductDto, Classified enum -> generated client -> gateway | agree |
| T2-T5 | exceptions doc vs. editRecordInUse behaviour | agree |
| T1 | step 6 runs the acceptance suite locally | refused on this machine |
| T2 | step 9 runs integration tests locally | refused on this machine |
| T4 | tests vs. code | agree |
| T5 | full guardrails vs. scoped run | CI on the wip branch counts |

Ruling: T1 step 6 and T2 step 9 are not run locally; the wip CI run covers them — heavy checks refuse here (CLAUDE.local.md) — cost if wrong: a failure shows one CI round later.
Task 1: implementer a8336b36e6d68945f, commit 0bef295e, in review
Task 1: minor (deferred): product-classification.steps.ts file header untrue for the classify When (own page, no note taken)
Task 1: minor (deferred): rename sending->sendingAsPrepared touches 14 call sites; no fix needed
Task 1: complete (commits a3981446..0bef295e, review clean)
Task 2: implementer a5d210ee366443e72, base 0bef295e, running
Task 2: commit 4e685d4b, in review. generate-swagger needed a prisma generate (stale shared image)
Task 3: complete (contract synced, only Task 2's additions)
Task 5 step 1: docs done, committed
Task 2: fix round 1/5 (3 addressed, 0 open — shared placement logic, DTO fields, comment; commits 3b1793ca..65879f2a)
Task 2: complete (commits 0bef295e..65879f2a, review clean)
Task 4: implementer a41469caaaf903ebf, base eb9804b6, running
Task 4: commit 731e45e5 (base 65879f2a), in review
Task 4: noted — CorrectionConfirmation gained an optional `change` line (spec wants old/new full name); edit notice reworded; audit `naming` label added
Task 4: noted — pre-existing axe fault scrollable-region-focusable in the correction confirmation, for the report
Task 4: minor (deferred): a11y/accessibility.spec.ts has no classify dialog state (filled, refused)
Task 4: minor (deferred): correction-confirmation-dialog mat-dialog-content lacks tabindex="0" (pre-existing axe fault)
Task 4: minor (deferred): field-labels.ts `naming` entry splits an older comment from its entries
Task 4: minor (deferred): product-form-dialog.ts settleChoices comment doesn't cover classify
Task 4: minor (deferred, plan-mandated): classify and edit buttons share the `edit` icon. Ruling: keep the plan's icon — cosmetic, one-word change — cost if wrong: two neighbouring buttons look alike
Task 4: complete (commits 65879f2a..731e45e5, review clean)
Rebased on 588e4871. Final review: ready to merge, no Critical/Important. One fix wave (field-labels order, Latin digits in the confirmation, two comments) from FIX_BASE 008b155e.
Ruling: a typed manual name ending in ` *` stays accepted — registration and edit accept it today and the spec names no refusal — cost if wrong: a classified product may still look starred until renamed
Ruling: tabindex on the shared correction confirmation, classify states in the a11y gate, and an integration case for the write are left as follow-ups — pre-existing fault or gate that is off — cost if wrong: a small keyboard fault stays
Local a11y: 16 product tests passed (incl. the page with the new button). CI run 52929392700 on dfbcf7c4 running.
Fix wave re-review: approved (008b155e..9c2ffde2). CI run 52929392700 (dfbcf7c4): success, the new scenarios included.
