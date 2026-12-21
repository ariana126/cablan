# Finance area 2: settlement terms and obligations — plan

Design: `docs/superpowers/specs/2026-12-21-finance-settlement-terms-design.md` (approved, `759e713`). Built through `/develop-feature`; each project goes to its own agent. Open a board issue for area 2 and reference it in every commit.

## Task 1 — Gherkin and pinned contract (me; you and Sina approve)
- Write `acceptance-tests/specs/finance/settlement-terms.feature` (Persian, tagged `@planned`). It covers each amount kind (fixed, percentage, «الباقی») and each due basis; completeness, the over-amount refusal and the rounding rule; the prepayment basis rule; deliveries, including «نامشخص» dates and the refusal to remove one a term uses; obligations on approval and after each area-1 move; changes after approval (reason required, old obligations out, new ones dated); the two flags; the Nosa hint; the three roles.
- Pin the HTTP contract in this plan: the shape of the terms, deliveries and obligations; `PUT` terms and `PUT` deliveries, each carrying a version and an optional reason; the 400/409 problem types with their Persian wording and the order they're checked; the audit change lines; the accessible names of the three page sections and the two dialogs.
- Checkpoint: Sina confirms after-invoice forecast dates (T6), the prepayment rule (T7), that close keeps the prepayment firm, and the rounding rule. Nothing is built before this.

## Task 2 — QA automates the scenarios (qa-engineer, parallel with Task 3)
- Seed pro-formas, including their Nosa payment-method text, through the testing endpoint, and set "today" through `testing/clock`. Preconditions go through the API; the edits and the page go through the UI.

## Task 3 — Backend domain and application (backend-engineer; checkpoint)
- Grow `ProformaStatus` with terms, deliveries and obligations; amount resolution and completeness; the table of obligation effects in §5.3, including area 1's moves; version check.
- Commands to save terms and to save deliveries; the list and one-pro-forma queries gain the two flags, resolved terms and obligations.

## Task 4 — Backend infrastructure (backend-engineer)
- Prisma migration (child tables), repository, controllers, exception mapping, `make generate-swagger`.
- The sales-data port gains `paymentTerms`: the Nosa adapter's `LEFT JOIN _PaymentMethods`, plus the in-memory source and seeding.
- Audit-log subscription and Persian rendering of the new events; still hidden from the Factory Manager.

## Task 5 — Frontend (frontend-engineer, after `make sync-api-contract`)
- Pro-forma page: the «شرایط تسویه», «برنامه تحویل» and «تعهدات» sections; the terms and deliveries dialogs (a reason once approved); history rows for the changes; the two new flag chips on the list. Refusals show inside the open dialog.

## Task 6 — Guardrails, review, docs, commit (me)
- `make fix-violations`, then the wip-branch CI run (scoped if `make acceptance-scope` allows), a review step, the finance CLAUDE.md files, and the big picture's §9 (area 2 done, next area 3).

## Task 7 — By hand on staging (me + you)
- Check the payment-method join against the real Nosa; enter terms for one real pro-forma and compare them with the sales team's text.

Review focus: an amount changed in Nosa after approval, close then reopen, a date filled in where it was «نامشخص», percentage rounding at 100 %, and two people editing the same pro-forma at once.
