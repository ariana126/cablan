# Finance area 2: settlement terms and obligations — design

- **Date:** 2026-12-21
- **Status:** Approved 2026-12-21
- **Roadmap:** `2026-12-08-finance-sales-receivables-big-picture-design.md`, §6 row 2. Where the two
  disagree, this document wins for area 2.
- **Source:** BRD v2.0 (`.tmp/BRD_Cablan_Sales_Business_V2.md`) §4.1, §5.1, §5.2, §6.2 (for what area 3
  will need), §8.
- **Builds on:** area 1 (pro-forma status): `2026-12-20-finance-proforma-status-design.md`, its plan's
  "Pinned contract", `acceptance-tests/specs/finance/proforma-status.feature`, the `ProformaStatus`
  aggregate in `backend/src/modules/finance/domain/`.

## 1. Intent

Area 1 records whether the customer accepted a pro-forma. Area 2 records **how and when the customer
will pay**, and, once the pro-forma is approved, turns that into the money the company counts on:
**firm** obligations (the prepayment, owed at its due date even if nothing has been paid, BRD §5.2) and
**forecast** obligations (the rest, expected but not yet owed). This is the first time Cablan holds
amounts the تراز (area 6) can put on a date. Area 3 turns forecasts into firm obligations as invoices
arrive; area 4 settles obligations with receipts.

The sales team agrees terms with the customer (by phone is fine) and today writes them into Nosa only
as free text (§2). A person enters them in Cablan, structured.

## 2. What Nosa holds (mapped 2026-12-21, dev stack, read-only)

- Nosa **has** structured fields for terms (`_Proformas.pr_PrepaymentPercent`, `pr_DueDate`, and a
  per-line due-date table `_ProformaTransDueDates`: `ptd_ProformaTransKey`, `ptd_Amount`, `ptd_Date`),
  but **none is used**: both columns are null on all 8 in-scope pro-formas and the table has 0 rows.
- The real terms are free text: each pro-forma points (`pr_PaymentMethodKey`) at a row of
  `_PaymentMethods` whose `pm_Name` the sales team writes per deal, e.g. «۱۰,۰۰۰,۰۰۰,۰۰۰ ریال پیش پرداخت
  الباقی نقدی», «۶۰ درصد پیش پرداخت الباقی نقد در زمان تحویل کالا», «چک ۱۴۰۵/۱۲/۱۵», «LC شش ماهه».
  `pr_Desc` sometimes repeats it.
- Nosa holds **no delivery dates** (`pr_DeliveryCondKey` is 1 everywhere).
- Every in-scope pro-forma's terms are for the whole pro-forma; none differs by line.

So terms and delivery dates are entered in Cablan, and Cablan shows Nosa's payment-method text beside
the form as the hint to enter from. (If the sales team ever starts filling Nosa's structured fields,
reading them is a later change; not this area.)

## 3. Goals, non-goals, anti-goals

**Goals**
- Every in-scope pro-forma can carry settlement terms and a delivery schedule, entered and changed in
  Cablan.
- Terms are **complete** only when they add up exactly to the pro-forma's final amount (incl. VAT,
  BRD §5.2) and every date they depend on is known; incomplete terms are visible, and an approved
  pro-forma with incomplete terms is flagged for follow-up (BRD §4.1, §8).
- Approving a pro-forma with complete terms creates its obligations; the moves of area 1 (step back,
  void, close, reopen) take them in and out of the totals as the BRD says (§5.5).
- Changing a delivery date moves the forecasts that depend on it (BRD §5.2).
- Every change after approval carries a reason and is traceable on the pro-forma and in the audit log.

**Non-goals (decided or later areas)**
- **Terms per line** (BRD §5.2 allows them): deferred by the user, 2026-12-21 — no real pro-forma uses
  them. Added when a real deal needs them; the shape in §6 must not make that a rewrite.
- Invoices and turning forecasts into firm obligations (area 3); receipts, allocation, credit and the
  "settled portion" (area 4); cheques (area 5); the تراز (area 6); replacement and add-on pro-formas
  (area 7); the follow-up inbox and the customer statement (area 8); opening obligations from before the
  start date (area 9).
- Overdue handling (an obligation whose date passed unpaid): area 6 leaves it out of the plan and area 8
  lists it. Area 2 shows dates only.
- Reading Nosa's unused structured term fields.

**Anti-goals**
- Storing any Nosa amount, date or name (D4). The pro-forma's final amount is read live every time; what
  Cablan stores are its own records: the terms as entered and the obligations it derived.
- An amount counted twice: at any moment, a pro-forma's active obligations add up to at most its terms'
  total, and firm and forecast never cover the same part.
- An obligation disappearing without a recorded move: obligations are never deleted, only taken out of
  the totals with the reason that took them out.
- A sync or job creating terms or obligations for pro-formas nobody acted on (D5, ADR 0005).

## 4. Decisions

| # | Decision |
|---|---|
| T1 | **Terms for the whole pro-forma only** (user, 2026-12-21). |
| T2 | **A term** has: an amount — a fixed Rial amount, a whole percentage of the final amount, or «الباقی» (the remainder, at most one term); whether it is a **prepayment** («پیش‌پرداخت»); one or more agreed **payment methods** — cash or transfer («نقد/واریز»), cheque («چک»), customer credit («اعتبار حساب مشتری»), goods («تسویه کالایی», e.g. copper); and a **due basis** — a fixed date, or N days (N ≥ 0) after approval, after a named delivery, or after the invoice of a named delivery. |
| T3 | **A delivery schedule**: one or more deliveries, each a date — or «نامشخص» while not yet agreed (BRD §4.1: approval may come before the delivery date) — and an optional note. Entered in Cablan. |
| T4 | **Complete terms**: they resolve to exactly the final amount, and every term's due date can be computed (a delivery-based term's delivery has a date). Cablan accepts saving incomplete terms; it refuses terms that exceed the final amount. |
| T5 | **Obligations on approval.** With complete terms, approving creates one obligation per term: **firm** for a prepayment term, **forecast** for every other term (BRD §5.1, §5.2). Approved with incomplete terms creates none; completing the terms later creates them then. |
| T6 | **Forecast dates.** After approval: approval date + N. After a delivery: that delivery's date + N. After the invoice of a delivery: that delivery's date + N, because the invoice date is the goods-issue date (BRD §6.2); area 3 replaces it with the real invoice date. Fixed: the date. |
| T7 | **A prepayment's due basis** is a fixed date or after approval, never a delivery or an invoice: a prepayment owed only after delivery is not a prepayment. |
| T8 | **Roles**: the System Admin, the sales manager and the sales accountant may each do everything here, as in area 1. Sina confirms in the Gherkin. |
| T9 | **Reasons**: entering or changing terms and deliveries while awaiting needs none (nothing is counted yet). Once approved, every change needs a reason (BRD §8: changing an obligation, moving a forecast date). |
| T10 | **No System Admin exception** (the rule for every new feature; none was asked for). |
| T11 | **Nosa's payment-method text and description are shown** on the pro-forma page beside the terms, read live. |

## 5. The rules in detail

### 5.1 Resolving a term's amount

- A fixed amount is a whole number of Rials, > 0.
- "N days" are calendar days.
- A percentage is a whole number 1–100 of the final amount, rounded down to a whole Rial.
- «الباقی» is the final amount minus every other term; it must come out > 0.
- If there is no «الباقی» term and the percentages alone reach 100 %, the rounding difference goes to
  the last percentage term, so the total is exact (my call).
- The resolved terms may add up to **less** than the final amount (saved, incomplete) but never more
  (refused: «مجموع شرایط تسویه از مبلغ نهایی پیش‌فاکتور بیشتر است.»).
- "The final amount" is the one area 0 reads (the open question on addition/deduction lines stands,
  big picture §9); whatever the adapter answers, terms are measured against it.

### 5.2 Validity of the parts

- At least one term to save terms at all. Terms are an ordered list; their order is the user's and is
  how they are shown and numbered (پیش‌پرداخت, قسط ۱, قسط ۲, …).
- A fixed due date and a delivery date are not before the pro-forma's own date. They may be in the past
  (a delivery already made; a prepayment due last week).
- A delivery- or invoice-based term names one delivery of the schedule. A delivery a term names can't be
  removed (refused, naming the terms).
- A prepayment's basis follows T7.
- Each refusal comes back as a 400 with a Persian detail, shown inside the open form.

### 5.3 What changes the obligations

Obligations are Cablan's own records, stored (area 3 will shrink forecasts by the user's choice, so
they can't be recomputed from terms forever). Each has: which term it came from, kind (firm / forecast),
amount, due date, methods, and state — **active** or **out** («خارج از محاسبه») with the move that took
it out. Out obligations stay visible on the pro-forma.

| Happens | Effect on obligations |
|---|---|
| Approve, terms complete | One active obligation per term (T5). |
| Approve, terms incomplete | None; the pro-forma is flagged (§5.4). |
| Terms become complete while approved | Created then, dated from the approval date already recorded. |
| Terms changed while approved (reason) | Every active obligation goes out («شرایط تسویه تغییر کرد»), and a fresh set is derived from the new terms. If the new terms are incomplete, none are derived. |
| Delivery schedule saved while approved (reason) | Only the obligations depending on a delivery **whose date changed** go out («تاریخ تحویل تغییر کرد») and come back re-dated (my call: "out and re-derived" rather than editing in place, so every old date stays in the history). Adding a delivery, removing one no term uses, or changing a note takes nothing out — still a recorded change with its reason (T9). A delivery whose date goes from «نامشخص» to a date may complete the terms, which then derives the obligations. |
| Step back (area 1) | Every active obligation goes out («برگشت به در انتظار تأیید»). Approving again derives a fresh set with the new approval date. (BRD §4.1 asks the user to decide each one; with no invoices or receipts yet there is nothing to decide. Areas 3 and 7 revisit this.) |
| Void (area 1) | Every active obligation goes out («باطل»). (BRD §4.1: unpaid obligations leave the totals; receipts to credit is area 4/7.) |
| Close (area 1) | Active **forecasts** go out («مختومه»); firm obligations stay active (BRD §4.1). |
| Reopen to approved | A fresh set is derived from the terms and the kept approval date, minus what stayed active: from void, all; from closed, the forecasts. |
| Reopen to awaiting | Nothing (none are active while awaiting). |

Terms and deliveries can be changed only while awaiting or approved (my call: a void or closed
pro-forma is reopened first).

### 5.4 Flags and the page

New flag on the list and page, computed at read time like area 1's:

| Flag | When | Shown for |
|---|---|---|
| Incomplete terms («شرایط تسویه ناقص») | no terms, or incomplete terms (T4) | approved |
| Obligations don't match the amount («مغایرت مبلغ با تعهدات») | approved, terms complete now, and the active obligations' total (zero if none) differs from the final amount Nosa answers now — Nosa edited in place (D5), including the case where an amount change made short terms complete without anyone saving them | approved |

Completeness is always computed live against today's final amount, so an amount changed in Nosa shows
at once: percentage and «الباقی» terms resolve to new amounts, fixed-only terms become incomplete, and
terms that now exceed the amount read as incomplete with the excess shown. Nothing stores the old
amount (D4); the mismatch is between Cablan's own obligations and Nosa's amount now. Obligations stay
as they are until a person re-saves the terms (with a reason), which re-derives them (§5.3); reads never
create or change obligations.

```
پیش‌فاکتور 1405091401 · بازرگانی آرین سیم · 168,520,000 ریال           وضعیت: تأییدشده
  ...facts, flags, moves, history as in area 1...

  شرایط تسویه                                               [ویرایش]
  در نوسا: «۱۰,۰۰۰,۰۰۰ ریال پیش پرداخت الباقی چک یک ماه پس از تحویل»
  #  نوع        مبلغ               روش پرداخت      سررسید
  1  پیش‌پرداخت  10,000,000 ریال   نقد/واریز       ۳ روز پس از تأیید
  2  قسط        الباقی (158,520,000) چک            ۳۰ روز پس از فاکتور تحویل ۱

  برنامه تحویل                                               [ویرایش]
  1  1405/10/05  مرحله اول

  تعهدات
  نوع       مبلغ           سررسید      روش        وضعیت
  قطعی     10,000,000     1405/09/17  نقد/واریز  فعال
  پیش‌بینی  158,520,000    1405/11/05  چک        فعال
  پیش‌بینی  158,520,000    1405/11/01  چک        خارج از محاسبه — تاریخ تحویل تغییر کرد
```

- Terms and deliveries are edited in dialogs on the page; once approved, the dialog asks for a reason.
- The terms show each resolved amount, and the sum against the final amount while incomplete.
- Obligations are listed active first, then out, each out one with what took it out.
- The history table (area 1) also lists terms and delivery changes, with their reasons.
- Persian copy, RTL, Jalali dates, amounts in Rial, per root `CLAUDE.md` and `cablan-design-system`.

### 5.5 Concurrency

As in area 1 (my call): every write carries what the user saw (a version of the pro-forma's record); if
it changed meanwhile, 409 and the page re-reads.

## 6. Approaches considered (aggregate boundary)

- **A. Grow area 1's record into the pro-forma's agreement (chosen, my call).** One aggregate per acted-on
  pro-forma holds status, approval date, moves, terms, deliveries and obligations. Every rule in §5.3 is
  a status move or a terms change touching obligations in the **same transaction** — approving and
  creating obligations can't half-happen, and "active obligations never exceed the terms" is one
  aggregate's invariant (Vernon: true invariants inside one aggregate). Cost: the aggregate grows; area
  3's conversions will grow it again, at which point splitting obligations out is reconsidered. It also
  means terms don't reference another record, so area 1's note (a `DependentsProbe` for the status
  record) does not apply: nothing outside the aggregate references it yet.
- **B. Terms and obligations as separate aggregates**, obligations created by a handler of
  `ProformaApproved`. Cleaner seams, but approval and its obligations commit apart: a crash between them
  leaves an approved pro-forma with no obligations and no flag. Rejected.
- **C. Obligations computed from terms at read time, nothing stored.** Least code now; area 3's
  "the user picks which forecasts shrink" makes obligations hold decisions that can't be recomputed.
  Rejected.

The term shape keeps per-line terms (T1) open: a later "terms of a line" is a second set of terms keyed
by line, with the same term type.

## 7. Shape (constraints; names are the builder's)

- **Backend, `finance` module.** The `ProformaStatus` aggregate grows (rename is the builder's call) with
  terms, deliveries and obligations as child collections in finance's own tables (a Prisma migration).
  Area 1's moves now also act on obligations (§5.3). New commands: save terms, save deliveries (each with
  an optional reason, required once approved). Domain events carry the reason and land in the audit log
  (ADR 0007), `recordType: 'Proforma'` as in area 1, with Persian renderings and change lines in the
  reader's words; still hidden from the Factory Manager.
- **Reading.** The one-pro-forma query adds terms (with resolved amounts and completeness), deliveries,
  obligations and Nosa's payment-method text and description; the list adds the two new flags. The
  sales-data port's pro-forma gains `paymentTerms` (the `_PaymentMethods.pm_Name` and `pr_Desc`, both
  nullable) — Nosa adapter: a `LEFT JOIN dbo._PaymentMethods ON pm_Key = pr_PaymentMethodKey`, verified by
  hand on staging; the in-memory source and `POST /testing/finance/proformas` gain the two fields.
- **Money** stays exact integers (`bigint`), Rial; never floating point.
- **"Today"** from the framework clock, as in area 1.
- **No new endpoint for obligations across pro-formas** — the تراز (area 6) and inbox (area 8) bring
  those.
- **Frontend `features/finance`:** the three sections and two dialogs on the pro-forma page, the two new
  flag chips on the list; refusals inside the open dialog.
- **Tests:** in-memory sales data only (D9).

## 8. Gherkin

No scenarios were agreed on a task card for this area, so the plan's first task writes the Gherkin in a new `acceptance-tests/specs/finance/settlement-terms.feature`
(Persian), with a checkpoint for the user and Sina; the build waits for it. It covers: entering terms of
each amount kind and due basis; completeness and the over-amount refusal; the prepayment basis rule;
deliveries and the refusal to remove a used one; obligations on approval (complete and incomplete), and
after each area-1 move; changing terms and a delivery date after approval (reason required, old
obligations out, new ones dated); the two flags; the Nosa hint; the roles. Sina is asked to confirm in
particular: T6 (an after-invoice installment forecast from its delivery date), T7, closing keeps the
prepayment firm, and the percentage rounding rule.

## 9. Open, outside this design

- Final amount vs Nosa's printed total (big picture §9) — terms are checked against whatever the
  adapter reads, so settling it may change which pro-formas show complete terms.
- How the sales team should record terms in Nosa going forward (operating protocol, BRD §3.3): keep the
  free text as today, now that Cablan holds the structured version.

## 10. Left to the builder

Names of the aggregate, tables, endpoints, events and components; the version used for concurrency;
the dialogs' markup within the design system (a row-per-term editor); where the sections sit on the
page; the reason's length cap (area 1's 500 is the default).

## Scenarios

Agreed with the stakeholder on the task card (adopted as `finance-settlement-terms`, 2026-12-21). They
replace §8's "the plan's first task writes the Gherkin" and its checkpoint: the scenarios are written,
tagged `@planned @task-finance-settlement-terms`, in
[settlement-terms.feature](../../../acceptance-tests/specs/finance/settlement-terms.feature); their
pending step definitions are in
[finance-settlement-terms.planned.steps.ts](../../../acceptance-tests/step-definitions/finance/finance-settlement-terms.planned.steps.ts).
The technical person decided, in the chat, that T6, T7, "close keeps the prepayment firm" and the
rounding rule needed no separate confirmation by Sina beyond the stakeholder's agreement on the card.
How to build them is in the [plan](../plans/2026-12-21-finance-settlement-terms.md), section
"Building the agreed scenarios".

Notes for the builder, read from the agreed scenarios:

- The System Admin (یاشار) is called «مدیرعامل» in the rule names, as in area 1.
- Refusals named in the scenarios, each a Persian problem detail: the over-amount sum, «الباقی» that
  resolves to zero, more than one «الباقی», a fixed due date before the pro-forma's date, a prepayment
  tied to a delivery or an invoice, a delivery date before the pro-forma's date, removing a delivery a
  term uses (naming the term), editing terms of a void or closed pro-forma, a missing reason once
  approved (area 1's `proforma-move-reason-required` wording is reused in the Gherkin), and a stale
  version («تغییر توسط کاربر دیگر», a 409).
- An out obligation reads «خارج از محاسبه — <what took it out>», with the §5.3 wordings.
- History rows: «ثبت شرایط تسویه», «ثبت برنامه تحویل», «تغییر برنامه تحویل» (and, by the same
  pattern, «تغییر شرایط تسویه»), each with its reason; entries at the same minute keep the order they
  were recorded in, newest first.
- A term's due basis is written in the Gherkin as «تاریخ <date>», «N روز پس از تأیید», «N روز پس از
  تحویل K» and «N روز پس از فاکتور تحویل K»; amounts as «<n> ریال», «<p> درصد» and «الباقی»; methods
  as «نقد/واریز», «چک», «اعتبار حساب مشتری», «تسویه کالایی», several joined by «، ».

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/settlement-terms.feature | feature | "شرایط تسویه، برنامه تحویل و تعهدات پیش‌فاکتورها" | new | - | - |
