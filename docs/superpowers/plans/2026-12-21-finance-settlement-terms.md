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

## Building the agreed scenarios

The scenarios were agreed on the task card when the task was adopted (spec, section "Scenarios"). That settles Task 1's Gherkin and its checkpoint: the feature file is written, and the checkpoint with Sina is not needed (the technical person's decision in the chat). Task 1 is left with pinning the HTTP contract. The other tasks stand as above. These steps come on top of them:

- **S1. Pin the contract against the agreed wording.** In Task 1's pinned contract, give every refusal in `acceptance-tests/specs/finance/settlement-terms.feature` its problem type and Persian detail. The «پیغام خطای …» names are: مجموع شرایط تسویه بیشتر از مبلغ نهایی, الباقی صفر, بیش از یک الباقی, سررسید قبل از تاریخ پیش‌فاکتور, سررسید نادرست پیش‌پرداخت, تاریخ تحویل قبل از تاریخ پیش‌فاکتور, حذف تحویل مورد استفاده در «…», تغییر شرایط تسویه در این وضعیت مجاز نیست, تغییر توسط کاربر دیگر, plus area 1's لزوم ذکر دلیل. Also pin how a due basis, an amount and the methods are written (spec, "Scenarios" notes), the out-obligation wording, and the history change labels.
- **S2. Real step definitions (Task 2, qa-engineer).** Replace every pending definition in `acceptance-tests/step-definitions/finance/finance-settlement-terms.planned.steps.ts` with real ones in a new `acceptance-tests/step-definitions/finance/settlement-terms.steps.ts`, using `{actor}`, `{actorName}`, `{string}` and `{int}` in place of the literal names, numbers and dates. Preconditions (passive «… باشد» Givens) go through the API and the testing endpoints: seed the Nosa payment-method text and description and a changed final amount through `POST /testing/finance/proformas`. The edits and the page (active «… می کند» Whens, the page's read-backs) go through the UI; «تلاش …» attempts go through the API. Area 1's refusal regex in `proforma-status.steps.ts` must not grow a second definition for a refusal of this feature; add this feature's refusals in its own file. Delete the `.planned.steps.ts` file when nothing pending is left in it.
- **S3. Remove the planned tags.** When the backend (Tasks 3–4) and the frontend (Task 5) make every scenario pass, remove `@planned @task-finance-settlement-terms` from the feature line of `acceptance-tests/specs/finance/settlement-terms.feature`. Nothing is replaced or removed: the feature is new.
- **S4. Check.** Run the acceptance scope for `specs/finance/` (all three finance features, because area 1's moves now also act on obligations). Then do Task 6.

## Pinned contract (Task 1 and S1, settled when the build started, 2026-12-21)

Extends area 1's pinned contract (`2026-12-20-finance-proforma-status.md`); everything there stands unless changed here.
All under `/api`, roles `FINANCE_ROLES`; every other role 403. Dates ISO `YYYY-MM-DD`, instants ISO 8601, money whole
Rials as JSON integers (stored `bigint`). "Today" is the framework clock's date in Asia/Tehran.

**Values**
- `amountKind`: `fixed` (`amount` = Rials > 0) | `percentage` (`amount` = whole 1–100) | `remainder` (`amount` null).
- `methods` (non-empty, no repeats, shown in this order): `cash` «نقد/واریز» | `cheque` «چک» | `credit` «اعتبار حساب مشتری» | `goods` «تسویه کالایی».
- `dueBasis`: `date` (`dueDate` set) | `after-approval` (`dueDays` ≥ 0) | `after-delivery` (`dueDays` ≥ 0, `deliveryNumber`) | `after-invoice` (`dueDays` ≥ 0, `deliveryNumber`). Fields a basis doesn't use are `null`.
- A delivery is identified by its **`number`** (a positive integer the user's schedule gives it, unique in the schedule; the frontend gives a new one max + 1). Numbers never shift when another delivery is removed. Shown sorted by number.
- Flags (area 1's order, then): `incomplete-terms` «شرایط تسویه ناقص» | `obligations-mismatch` «مغایرت مبلغ با تعهدات». Both only while `approved` (design §5.4); `incomplete-terms` when there are no terms or they are incomplete; `obligations-mismatch` when the terms are complete now and the active obligations' total (0 if none) ≠ the final amount now. Never both.
- Obligation `kind`: `firm` «قطعی» (from a prepayment term) | `forecast` «پیش‌بینی». `state`: `active` «فعال» | `out`. `outReason`: `terms-changed` «شرایط تسویه تغییر کرد» | `delivery-date-changed` «تاریخ تحویل تغییر کرد» | `stepped-back` «برگشت به در انتظار تأیید» | `voided` «باطل» | `closed` «مختومه». An out obligation reads «خارج از محاسبه — <outReason label>».
- History `move` gains `register-terms` «ثبت شرایط تسویه», `change-terms` «تغییر شرایط تسویه», `register-deliveries` «ثبت برنامه تحویل», `change-deliveries` «تغییر برنامه تحویل» (terms: «ثبت» when the pro-forma had no terms before; deliveries: «ثبت» for the first deliveries save in its history, so a schedule emptied and saved again reads «تغییر»; else «تغییر»). For these `fromStatus` = `toStatus` = the status at the time, `approvalDate` null, `reason` the reason or null. History is newest first; entries at the same instant keep their recording order, newest first (a sequence, not `at` alone — the test clock is frozen).

**Resolving** (design §5.1): percentage = ⌊final × p / 100⌋; when there is no remainder term and the percentages sum to 100, the rounding difference goes to the last percentage term; remainder = final − every other resolved term. A term's **title** is computed by the server: prepayment terms «پیش‌پرداخت» (numbered «پیش‌پرداخت 1», «پیش‌پرداخت 2» only when there are several), the others «قسط 1», «قسط 2», … in list order. A term's `dueOn` is computed: `date` → it; `after-approval` → approval date + N while the pro-forma has an approval date, else null; `after-delivery` / `after-invoice` → that delivery's date + N, null while its date is «نامشخص». Complete = the resolved total equals the final amount now, every resolved amount > 0, and no delivery/invoice term's delivery is undated.

**`GET /finance/proformas`** — each item's `flags` may hold the two new flags. Nothing else changes.

**`GET /finance/proformas/:reference`** — `ProformaDetailView` gains:
- `version: number` — the pro-forma's record version, 0 while nobody has acted on it; every write (a move, terms, deliveries) bumps it.
- `nosaPaymentMethod: string | null`, `nosaDescription: string | null` — Nosa's `_PaymentMethods.pm_Name` and `pr_Desc`, live.
- `settlementTerms: SettlementTermsView | null` (null = no terms ever saved):
  `{ terms: SettlementTermView[], total: number /* resolved sum */, finalAmount: number, complete: boolean }`,
  `SettlementTermView = { title, prepayment: boolean, amountKind, amount: number | null, resolvedAmount: number /* may be ≤ 0 for a remainder once Nosa's amount fell */, methods, dueBasis, dueDate: string | null, dueDays: number | null, deliveryNumber: number | null, dueOn: string | null }`, in the user's order.
- `deliveries: { number: number, date: string | null, note: string | null }[]` — `[]` when none, sorted by number.
- `obligations: ObligationView[]` — `{ termTitle: string, kind, amount: number, dueDate: string, methods, state, outReason: string | null, outAt: string | null }`; active first (term order), then out (most recently taken out first, then term order). `[]` when none.

**`PUT /finance/proformas/:reference/settlement-terms`** → **204**. Body:
`{ expectedVersion: number, reason?: string | null, terms: [{ prepayment: boolean, amountKind, amount: number | null, methods: string[], dueBasis, dueDate: string | null, dueDays: number | null, deliveryNumber: number | null }] }` (at least one term).

**`PUT /finance/proformas/:reference/deliveries`** → **204**. Body:
`{ expectedVersion: number, reason?: string | null, deliveries: [{ number: number, date: string | null, note: string | null }] }` (may be empty; note trimmed, ≤ 200 chars, blank = null).

`reason` is trimmed, 1–500 characters; required only while `approved`, ignored (not stored) while `awaiting`. Checks, in this order, for both PUTs:
1. 404 `proforma-not-found`.
2. 409 `proforma-changed` — `expectedVersion` ≠ the current version; «این پیش‌فاکتور در این فاصله توسط کاربر دیگری تغییر کرده است. صفحه را دوباره بارگذاری کنید.»
3. 409 `settlement-not-editable` — status `void` or `closed`; «شرایط تسویه و برنامه تحویل پیش‌فاکتور باطل یا مختومه تغییر نمی کند؛ ابتدا آن را بازگشایی کنید.»
4. 400 `proforma-move-reason-required` (area 1's type, reused) — approved and reason missing or blank; «دلیل را بنویسید.»
5. Malformed body (a missing field a basis needs, a bad enum, amount ≤ 0, percentage outside 1–100, empty `methods`, repeated delivery numbers, no terms; also `dueDays` > 36,500 and amounts past `Number.MAX_SAFE_INTEGER`) → the usual 400 `validation-error`. *As built*, the framework's validation answers this **before** checks 1–4; fields a term's kind or basis doesn't use are ignored, not refused.
6. Terms only, in this order:
   - 400 `settlement-terms-multiple-remainders` «فقط یک ردیف شرایط تسویه می تواند الباقی باشد.»
   - 400 `settlement-prepayment-due-basis` «سررسید پیش‌پرداخت باید تاریخی ثابت یا چند روز پس از تأیید باشد.»
   - 400 `settlement-due-date-before-proforma` «تاریخ سررسید نمی تواند قبل از تاریخ پیش‌فاکتور باشد.»
   - 400 `settlement-delivery-not-found` «تحویل <n> در برنامه تحویل این پیش‌فاکتور نیست.»
   - 400 `settlement-terms-exceed-final-amount` «مجموع شرایط تسویه از مبلغ نهایی پیش‌فاکتور بیشتر است.»
   - 400 `settlement-remainder-zero` «الباقی صفر می شود؛ ردیف الباقی را بردارید یا مبالغ دیگر را کم کنید.» Also given whenever a «الباقی» term sits beside percentages that sum to 100 or more, whatever the rounding leaves.
   Deliveries only, in this order:
   - 400 `delivery-date-before-proforma` «تاریخ تحویل نمی تواند قبل از تاریخ پیش‌فاکتور باشد.»
   - 409 `delivery-in-use` «تحویل <n> در «<title>»، «<title>» استفاده شده است و حذف نمی شود.» with extension `terms: string[]` (the titles).

**Effects** — design §5.3, in the same transaction as the change. Terms saved while approved: every active obligation goes out `terms-changed`, a fresh set is derived if the new terms are complete. Deliveries saved while approved: only obligations whose delivery's date changed (dated → other date, or dated → «نامشخص») go out `delivery-date-changed` and come back re-dated when computable; if the save makes incomplete terms complete and none are active, the set is derived. An obligation derived for a term that has none (reopen from closed, a delivery dated again) takes the term's amount as resolved today, capped in term order so the active total never exceeds today's final amount (a term whose cap is ≤ 0 gets none). Obligations have their own id and are never deleted. Approve derives when complete (dated from the approval date); step back / void take all active out (`stepped-back` / `voided`); close takes active forecasts out (`closed`); reopen to approved derives the terms' set minus the kinds still active (from void all, from closed the forecasts). Reads never create or change obligations.

**Audit log** — `recordType: 'Proforma'`, subject as area 1. Actions `TermsRegistered` «ثبت شرایط تسویه», `TermsChanged` «تغییر شرایط تسویه», `DeliveriesRegistered` «ثبت برنامه تحویل», `DeliveriesChanged` «تغییر برنامه تحویل». Change lines: `settlementTerms` «شرایط تسویه» (before null on register; each value one line per term joined by «؛ », e.g. «پیش‌پرداخت: 30 درصد، نقد/واریز، 3 روز پس از تأیید؛ قسط 1: الباقی، چک، 30 روز پس از فاکتور تحویل 1»), `deliveries` «برنامه تحویل» (e.g. «تحویل 1: 1405/10/05 (مرحله اول)؛ تحویل 2: نامشخص»), `reason` «دلیل» (only when given). Jalali dates with Latin digits. Still visible to the System Admin only.

**Writing in the page (and in the Gherkin)** — amounts: fixed «50,000,000», percentage «30 درصد: 49,776,000», remainder «الباقی: 116,144,000»; due basis: fixed date «1405/09/20», «N روز پس از تأیید», «N روز پس از تحویل K», «N روز پس از فاکتور تحویل K»; methods joined by «، » in the values order above. The page writes digits in Persian (the suite normalises).

**UI markup contract** (the frontend may deviate only with a reason in its report) — on `/finance/proformas/:reference`, after the facts and flags, before «سابقه», three `<section>` regions named by their `<h2>`:
- **«شرایط تسویه»**: a `<dl>` with «روش پرداخت در نوسا» and «توضیحات در نوسا» («ثبت نشده» when null), «وضعیت شرایط تسویه» («کامل» / «ناقص» / «ثبت نشده») and, when terms exist, «جمع شرایط تسویه (ریال)» «<total> از <final>»; a table «شرایط تسویه» with columns «عنوان», «مبلغ», «روش پرداخت», «سررسید», «تاریخ سررسید» (`dueOn`, Jalali, «نامشخص» when null); with no terms the paragraph «شرایط تسویه ثبت نشده است.» instead of the table; a button «ویرایش شرایط تسویه» while awaiting or approved.
- **«برنامه تحویل»**: a table «برنامه تحویل» with columns «تحویل», «تاریخ» («نامشخص» when null), «توضیح» («-» when null); with none, «برنامه تحویل ثبت نشده است.»; a button «ویرایش برنامه تحویل» while awaiting or approved.
- **«تعهدات»**: a table «تعهدات» with columns «نوع», «مبلغ», «سررسید», «روش پرداخت», «وضعیت»; with none, «تعهدی ثبت نشده است.».
- Terms dialog «ویرایش شرایط تسویه»: one `role="group"` per row named «ردیف N»; inside it `mat-select`s «نوع» («پیش‌پرداخت» / «قسط»), «نوع مبلغ» («مبلغ ثابت» / «درصد» / «الباقی»), an input «مبلغ (ریال)» or «درصد» per kind (none for الباقی), a multiple `mat-select` «روش پرداخت», a `mat-select` «مبنای سررسید» («تاریخ ثابت» / «پس از تأیید» / «پس از تحویل» / «پس از فاکتور تحویل»), then the shared Jalali date field «تاریخ سررسید», or «تعداد روز» plus (for the two delivery bases) a `mat-select` «تحویل» with options «تحویل K»; a button «حذف ردیف N». Below the rows «افزودن ردیف»; a textarea «دلیل» only while approved; «ثبت» / «انصراف». Opens with the saved terms (or one empty row).
- Deliveries dialog «ویرایش برنامه تحویل»: one `role="group"` per delivery named «تحویل K»; inside it the Jalali date field «تاریخ تحویل», a checkbox «تاریخ نامشخص» (disables the date), an input «توضیح», a button «حذف تحویل K». «افزودن تحویل»; «دلیل» only while approved; «ثبت» / «انصراف».
- A refusal shows in the open dialog's alert (reason-required may be the field's error); on 409 `proforma-changed` the page re-reads. The history table writes the four new moves by their labels above.

**Seeding** — `POST /testing/finance/proformas` items gain optional `paymentMethod: string | null` and `description: string | null` (absent = null). The in-memory source gives references by seeding position (`in-memory-<n>`), so a re-seed that changes one pro-forma's amount must send the same list in the same order to keep the references (and the pro-formas' records) the same.
