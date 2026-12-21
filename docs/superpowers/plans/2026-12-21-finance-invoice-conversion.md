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

## Building the agreed scenarios (added at adoption, 2026-12-21)

The Gherkin of Task 1 is already written and agreed: `acceptance-tests/specs/finance/invoice-conversion.feature`, one new feature file (the spec's "Scenarios" table), tagged `@planned @task-finance-invoice-conversion` on its feature line. Its pending steps are in `acceptance-tests/step-definitions/finance/finance-invoice-conversion.planned.steps.ts`. Task 1 now only pins the HTTP contract (the Persian refusal names and labels listed in the spec's §12 map onto its problem types and strings); Tasks 2–7 stand as written. Nothing is replaced or removed in other feature files.

- **S1 — Automate (part of Task 2).** Replace every pending definition in `finance-invoice-conversion.planned.steps.ts` with a real one in a new `acceptance-tests/step-definitions/finance/invoice-conversion.steps.ts`, generalising the literal steps with `{actor}`/`{actorName}`/`{string}` where the same wording recurs (invoice numbers, pro-forma numbers, the roles, the refusal names — add the new refusals to one map the way `proforma-status.steps.ts` does). Where a step of area 2 is still pending in `finance-settlement-terms.planned.steps.ts` («شرایط تسویه پیش‌فاکتور "1405090801" به صورت زیر ثبت شده باشد», «تعهدات (فعال) پیش‌فاکتور … به صورت زیر باشد», the delivery-date change, «پیغام خطای سررسید قبل از تاریخ پیش‌فاکتور …», «پیغام خطای تغییر توسط کاربر دیگر …»), use area 2's real definition once #172 has landed and do not define it twice; the obligations table gains the «فاکتور» column. Then delete `finance-invoice-conversion.planned.steps.ts`.
- **S2 — Seeding.** The in-memory sales data and the testing seeding endpoint take invoices with per-pro-forma amounts (one invoice may carry several pro-formas), and can change an invoice's amount for a pro-forma, unlink it or delete it (the mismatch and stale-proposal scenarios).
- **S3 — Make them pass.** Tasks 3–5 make every scenario of the file pass, including the §5.6 interactions (void/step back not offered and refused, terms change refused, reopen restores the shrunk forecasts, re-dated forecasts keep their amount, no «مغایرت مبلغ با تعهدات» after a surplus).
- **S4 — Remove `@planned @task-finance-invoice-conversion`** from the feature line of `invoice-conversion.feature` once all its scenarios pass, in the same change as S1–S3; check that no `@planned` or `@task-finance-invoice-conversion` tag and no pending step of this task is left.

Must be finished first: #172

## Pinned contract (Task 1, settled when the build started, 2026-12-21)

Extends areas 1 and 2's pinned contracts (`2026-12-20-finance-proforma-status.md`,
`2026-12-21-finance-settlement-terms.md`); everything there stands unless changed here. All under `/api`, roles
`FINANCE_ROLES`, every other role 403. Dates ISO `YYYY-MM-DD`, instants ISO 8601, money whole Rials as JSON integers
(stored `bigint`). An invoice is identified by its **`reference`** (Nosa's `sart_Key`, opaque; in memory `inv-<number>`);
its number, date and amounts are read live and never stored on finance's records (D4).

**Values**
- Flags, after area 2's, in this order: `invoice-to-convert` «فاکتور تبدیل‌نشده» (Nosa links an invoice to it that has no
  active conversion here) | `invoice-mismatch` «مغایرت فاکتور» (an active conversion whose invoice Nosa no longer links to
  it, no longer holds, or now gives another amount for it than the conversion's `invoiceAmount`). Both **any status**.
  `obligations-mismatch` now compares the final amount with the active obligations' total **minus the active
  conversions' surplus**.
- Obligation `outReason` gains `converted` «تبدیل به قطعی، فاکتور <number>» (a forecast a conversion shrank) and
  `conversion-undone` «برگشت تبدیل» (a conversion's firm obligation, and the forecast row an undo replaced). An out row
  still reads «خارج از محاسبه — <label>».
- Obligation order (replaces area 2's): **active** first — firm before forecast; firms not from an invoice in term order,
  then firms from invoices by conversion order, then term order; forecasts in term order — then **out**, the most
  recently taken out first (by `outVersion`), then the same order as active.
- History `move` gains `convert-invoice` «تبدیل فاکتور <number>» and `undo-conversion` «برگشت تبدیل فاکتور <number>»;
  `fromStatus` = `toStatus` = `approved`, `approvalDate` null, `reason` the reason or null.
- `allowedMoves` leaves out `step-back` and `void` while any conversion is active (approved then offers only `close`).

**The proposal** — design §5.2 exactly. F = the final amount now, Pp = the prepayment terms' resolved sum, installments
A₁…Aₖ (Ai = F − Pp), U = the share used by active conversions, I = the invoice's amount for this pro-forma.
`s = min(⌊I × Pp / F⌋, Pp − U)`, `f = I − s`, `fⱼ = ⌊f × Aⱼ / Ai⌋`, remainder to the last installment, a 0 row dropped;
no installment → one row of `f` dated the invoice date with the last prepayment term's methods (its `termPosition`).
Due: `date` → it; `after-approval` → approval date + N; `after-delivery` / `after-invoice` → **invoice date + N**.
Shrinks: each installment's active forecast by its `fⱼ` down to 0, the rest from the other active forecasts in term
order, total `min(f, Σ active forecasts)`; `surplus = f − that total`. Remainder dates default to the forecast's due date.

**`GET /finance/proformas`** — `flags` may hold the two new flags. The list reads invoices once (all linked invoices since
the start date), never per pro-forma.

**`GET /finance/proformas/:reference`** — `ProformaDetailView` gains (and `ObligationView`, `ProformaMoveView` grow):
- `ObligationView` gains `id: string` (the obligation's identity), `invoice: InvoiceRefView | null` (the invoice a firm
  obligation came from) and `outInvoice: InvoiceRefView | null` (set when `outReason` is `converted`), where
  `InvoiceRefView = { reference: string, number: string | null /* null when Nosa no longer holds it */ }`.
- `ProformaMoveView` gains `invoice: InvoiceRefView | null` (set for the two new moves).
- `invoices: ProformaInvoiceView[]` — every invoice Nosa links to it now, plus any invoice of an active conversion Nosa no
  longer links; sorted by date, then number (unlinked last). `ProformaInvoiceView = { reference: string, number: string |
  null, date: string | null, amountForProforma: number | null /* null when not linked */, totalAmount: number | null,
  linked: boolean, status: 'converted' | 'not-converted', canConvert: boolean /* every §5.1 condition holds */,
  canUndo: boolean /* converted and the pro-forma approved */ }`. `[]` when none.

**`GET /finance/proformas/:reference/invoices/:invoiceReference/conversion-proposal`** → 200
`{ invoice: { reference, number, date, amountForProforma, totalAmount }, prepaymentShare: number, prepaymentShareLeft:
number /* Pp − U before this invoice */, convertible: number /* f */, firm: [{ termPosition: number, termTitle: string,
amount: number, dueDate: string, methods: string[] }], shrinks: [{ obligationId: string, termTitle: string,
currentAmount: number, shrink: number, remainingAmount: number, remainderDueDate: string }] /* every active forecast,
term order, shrink 0 included */, shrinkTotal: number, surplus: number, version: number }`. Refused like convert's
checks 1, 4–8 below (no body checks).

**`POST /finance/proformas/:reference/invoices/:invoiceReference/conversion`** → **204**. Body:
`{ expectedVersion: number, expectedInvoiceAmount: number, reason?: string | null, firm: [{ termPosition: number,
amount: number, dueDate: string }], shrinks: [{ obligationId: string, shrink: number, remainderDueDate: string }] }`.
`firm` must hold exactly the proposal's term positions, once each; `shrinks` only active forecasts, once each (an
active forecast left out shrinks 0, date kept). `reason` trimmed, 1–500; required only when any firm amount or date, any
shrink or any remainder date differs from the proposal. Checks, in this order:
1. 404 `proforma-not-found`; 404 `proforma-invoice-not-found` «این فاکتور در نوسا از روی این پیش‌فاکتور صادر نشده است.»
2. 409 `proforma-changed` (area 2's, version).
3. 409 `invoice-amount-changed` «مبلغ این فاکتور برای این پیش‌فاکتور در نوسا تغییر کرده است؛ پیشنهاد را دوباره ببینید.» —
   `expectedInvoiceAmount` ≠ the amount now.
4. 409 `proforma-not-approved` «این پیش‌فاکتور تأییدشده نیست.»
5. 409 `settlement-terms-incomplete` «شرایط تسویه این پیش‌فاکتور کامل نیست؛ ابتدا آن را کامل کنید.»
6. 409 `obligations-mismatch` «مبلغ نهایی این پیش‌فاکتور در نوسا با تعهدات آن نمی خواند؛ ابتدا شرایط تسویه را دوباره ثبت کنید.»
7. 409 `invoice-already-converted` «این فاکتور قبلاً برای این پیش‌فاکتور تبدیل شده است.»
8. 409 `invoice-amount-zero` «مبلغ این فاکتور برای این پیش‌فاکتور صفر است.» (I ≤ 0)
9. Malformed body → 400 `validation-error` (as usual; also positions/ids outside the sets above, repeats).
10. 400 `conversion-firm-amount-zero` «مبلغ هر تعهد قطعی باید بیشتر از صفر باشد.»
11. 400 `settlement-due-date-before-proforma` (area 2's, reused) — a firm due date or a remainder date before the
    pro-forma's date.
12. 400 `conversion-firm-total-mismatch` «جمع تعهدات قطعی باید با مبلغ قابل تبدیل برابر باشد.» (extension `expected`)
13. 400 `conversion-forecast-below-zero` «هیچ پیش‌بینی ای نمی تواند کمتر از صفر شود.»
14. 400 `conversion-shrink-total-mismatch` «جمع کاهش پیش‌بینی ها باید با مبلغ قابل تبدیل برابر باشد.» (extension `expected`
    = `min(f, Σ active forecasts)`)
15. 400 `proforma-move-reason-required` (area 1's, reused) «دلیل را بنویسید.»

**`POST /finance/proformas/:reference/invoices/:invoiceReference/conversion-undo`** → **204**. Body
`{ expectedVersion: number, reason: string }`. Checks: 404 `proforma-not-found`; 404 `invoice-conversion-not-found`
«این فاکتور برای این پیش‌فاکتور تبدیل نشده است.» (no active conversion; Nosa's link is **not** required); 409
`proforma-changed`; 409 `proforma-not-approved`; 400 `proforma-move-reason-required`.

**Changed refusals of areas 1–2** — a move `step-back` / `void` with an active conversion: 409
`proforma-has-converted-invoices` «این پیش‌فاکتور فاکتور تبدیل‌شده دارد؛ ابتدا تبدیل‌ها را برگردانید.», right after
`proforma-move-not-allowed`. `PUT …/settlement-terms` with an active conversion: 409
`settlement-terms-locked-by-conversion` «شرایط تسویه پیش‌فاکتوری که فاکتور تبدیل‌شده دارد تغییر نمی کند؛ ابتدا تبدیل‌ها را
برگردانید.», right after `settlement-not-editable`. Deliveries stay editable.

**Effects** (one transaction with the version bump, design §5.4, §5.6): convert — each firm row a new active `firm`
obligation (its term's title and methods, linked to the conversion); each shrunk forecast (shrink > 0, or its
remainder date moved) out `converted`, and back as a new active forecast with the remainder (same term, the remainder
date) when the remainder > 0; the conversion records invoice reference, `invoiceAmount` (I), `prepaymentShare` (s),
`surplus`, the obligations it made and the shrinks (forecast taken out, shrink, row that came back), reason, who, when.
Undo — its firm obligations out `conversion-undone`; for each shrink, the forecast row active now for that term (the row
that came back, or its later re-dating) out `conversion-undone` and a new active row with that amount + the shrink and
its current date; when none is active (shrunk to 0), a new row of the shrink dated like the row the conversion took out
(re-dated if its delivery's date changed since); the conversion marked undone (who, when, reason), kept. Close — as
area 2 (forecasts out `closed`, firms stay). Reopen closed → approved — the forecasts the close took out come back as
they were (amount, date), instead of being re-derived. Delivery date changed — a re-dated forecast keeps its current
amount; invoice firms never move.

**Audit log** — `recordType: 'Proforma'`. Actions `InvoiceConverted` «تبدیل فاکتور», `ConversionUndone` «برگشت تبدیل
فاکتور». Change lines (values as they stood, Jalali dates, Latin digits, amounts grouped «7,000,000»): `invoice`
«فاکتور» (its number), `invoiceAmount` «مبلغ فاکتور برای پیش‌فاکتور», `prepaymentShare` «سهم پیش‌پرداخت»,
`firmObligations` «تعهد قطعی» («قسط 1: 7,000,000، 1405/11/02؛ قسط 2: …»), `forecastShrinks` «کاهش پیش‌بینی»
(«قسط 1: 35,000,000 → 28,000,000، 1405/11/05؛ …»), `surplus` «مازاد» (only when > 0), `reason` «دلیل» (only when given).
Undo carries `invoice` and `reason`. Still the System Admin's only.

**UI markup contract** (the frontend may deviate only with a reason in its report) — on `/finance/proformas/:reference`,
after «تعهدات», before «سابقه»:
- `<section>` named by its `<h2>` **«فاکتورها»**: a table «فاکتورها» with columns «شماره», «تاریخ», «مبلغ برای این
  پیش‌فاکتور», «مبلغ کل فاکتور», «وضعیت» («تبدیل‌شده» / «تبدیل‌نشده»), «اقدامات»; a missing number reads
  «<reference> (در نوسا یافت نشد)», a missing amount «-». Buttons «تبدیل فاکتور <number> به تعهد قطعی» (when
  `canConvert`) and «برگشت تبدیل فاکتور <number>» (when `canUndo`). With none: «فاکتوری از این پیش‌فاکتور در نوسا
  صادر نشده است.»
- The «تعهدات» table gains a column «فاکتور» after «روش پرداخت»: the invoice's number, «-» when none.
- Conversion dialog named «تبدیل فاکتور <number> به تعهد قطعی»: a `<dl>` with «مبلغ برای این پیش‌فاکتور (ریال)», «سهم
  پیش‌پرداخت (ریال)», «مانده سهم پیش‌پرداخت پیش از این فاکتور (ریال)», «مبلغ قابل تبدیل (ریال)»; one `role="group"` per
  firm row named «تعهد قطعی <termTitle>» with an input «مبلغ (ریال)», the shared Jalali date field «سررسید» and the
  methods as text; one `role="group"` per active forecast named «کاهش پیش‌بینی <termTitle>» showing «مبلغ فعلی» and
  «مبلغ پس از کاهش» (live) as text, an input «کاهش (ریال)» and the Jalali date field «تاریخ مانده»; live totals «جمع
  تعهد قطعی» and «جمع کاهش پیش‌بینی»; a textarea «دلیل»; «تبدیل» / «انصراف». Opens with the proposal.
- Undo dialog «برگشت تبدیل فاکتور <number>»: textarea «دلیل», «ثبت» / «انصراف».
- Refusals show in the open dialog's alert; on 409 `proforma-changed` / `invoice-amount-changed` the page re-reads (and
  the conversion dialog its proposal). Flag, out-reason and history labels as above; audit-log labels for the two
  actions and seven change keys.

**Seeding** — `POST /testing/finance/invoices` → 204, `{ invoices: [{ number: string, date: string, totalAmount:
number, lines: [{ proformaNumber: string, amount: number }] }] }` replaces every in-memory invoice (the finance test
reset clears them). An invoice's `reference` is `inv-<number>`, so a re-seed that changes an amount, drops a line
(unlinks) or drops the invoice (deletes) keeps references stable. A line names a series-20 pro-forma by number; Nosa's
adapter reads design §2's SQL plus each invoice's total.
