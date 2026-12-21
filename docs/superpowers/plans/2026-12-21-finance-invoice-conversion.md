# Finance area 3: invoice conversion — plan

Design: `docs/superpowers/specs/2026-12-21-finance-invoice-conversion-design.md` (approved 2026-12-21, `d9e84ee`). Built through `/develop-feature`, **after area 2 (#172) has landed**, on area 2's real code; each project goes to its own agent. Open a board issue for area 3 and reference it in every commit.

## Task 0 — Docs (done with this plan)
- Design marked approved; big picture §6 row 3 narrowed, a new row "invoices without a pro-forma" (depends on 3), the goods-request slip added to the operating protocol, §9 "Next" updated.

## Task 1 — Gherkin and pinned contract (me; you and Sina approve)
- Write `acceptance-tests/specs/finance/invoice-conversion.feature` (Persian, `@planned`): the «فاکتورها» section; the BRD example (6,000,000 share, two 7,000,000 firm obligations, forecasts 35,000,000 → 28,000,000); share used up (two 10,000,000); a surplus invoice; an invoice of two pro-formas; adjusting amounts and dates (reason, totals enforced); choosing which forecasts shrink; undo, including a forecast cut to zero; the refusals of §5.1 and §5.6; the two flags; the three roles.
- Pin the HTTP contract here: the invoices and conversions in the pro-forma read, the proposal read, `POST` convert and undo (version, invoice amount seen, reason), the 400/409 problem types with their Persian wording and check order, audit change lines, accessible names of the section and the dialog.
- Checkpoint: Sina confirms the §5.2 formula (invoice date + N for delivery-based terms), refusing void/step back and terms changes after conversion, and the reopen for a closed pro-forma's late invoice. Nothing is built before this.

## Task 2 — QA automates the scenarios (qa-engineer, parallel with Task 3)
- Seed pro-formas and their linked invoices (per-pro-forma amounts) through the testing endpoint; "today" through `testing/clock`. Preconditions through the API; converting, undoing and the page through the UI.

## Task 3 — Backend domain and application (backend-engineer; checkpoint)
- The proposal as a pure domain function, unit-tested on the BRD example, share used up, surplus, the excess passed on in term order, no installments, rounding.
- Conversions in area 2's aggregate: convert (C4 limits, C5 shrink, reason rules), undo, the §5.1 refusals, and the §5.6 changes to area 1's moves and area 2's rules (void/step back/terms refused, reopen restores, re-dated forecast keeps its amount, the mismatch flag net of surplus).
- Commands convert and undo; the pro-forma read gains invoices, conversions and the proposal; the list gains the two flags.

## Task 4 — Backend infrastructure (backend-engineer)
- Prisma migration (conversion tables, an obligation's conversion link), repository, controllers, exception mapping, `make generate-swagger`.
- Sales-data port: invoices linked to pro-formas (all since the start date, and one pro-forma's), Nosa adapter with §2's SQL plus the invoice total, the in-memory source and seeding.
- Audit events with the invoice number and amounts as they stood; Persian rendering; still hidden from the Factory Manager.

## Task 5 — Frontend (frontend-engineer, after `make sync-api-contract`)
- Pro-forma page: the «فاکتورها» section, the conversion dialog (editable firm rows and shrinks, live totals, a reason when it differs), undo with a reason, invoice numbers on firm obligations, «در نوسا یافت نشد»; the two flag chips on the list; history rows. Refusals inside the open dialog.

## Task 6 — Guardrails, review, docs, commit (me)
- `make fix-violations`, the wip-branch CI run (scoped if `make acceptance-scope` allows), a review step, the finance CLAUDE.md files, big picture §9 (area 3 done).

## Task 7 — By hand on staging (me + you)
- Run the invoice reads against the real Nosa; check that `sart_Series` is the invoice number the office knows; convert invoice 10347 and compare.

Review focus: an amount changed in Nosa after conversion, an invoice re-linked in Nosa, undo after a delivery date changed, two people converting the same invoice at once, an invoice bigger than all forecasts left.
