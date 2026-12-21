# Finance area 4: receipts, allocation and customer credit — plan

Design: `docs/superpowers/specs/2026-12-21-finance-receipts-credit-design.md` (approved 2026-12-21).
Built through `/develop-feature`, **after area 3 has landed** (and area 2, #172, before it), on their
real code. Each project goes to its own agent. Open a board issue for area 4 and reference it in every
commit. Area 4b (goods settlement, deposits with no known customer) is not in this plan.

## Global constraints
- Nothing from Nosa is stored but receipt references (D4). Money is `bigint` Rial, rounded from Nosa as
  area 0 rounds. Reasons are trimmed, 1–500 characters. Every write carries the account's version; a
  stale one is a 409 «تغییر توسط کاربر دیگر».
- Only firm obligations are settled (R5). Methods are shown, never enforced (R11). Opening credit is
  the System Admin's alone (R8). No System Admin exception (R10).
- No test reaches Nosa (D9). Persian, RTL, Jalali, `cablan-design-system`.

## Task 0 — Docs (done with this plan)
- Design marked approved. Big picture §6: row 4 narrowed, and a new row **4b** (goods settlement and
  deposits with no known customer), depending on 4. §9 "Next" updated.

## Task 1 — Gherkin and pinned contract (me; you and Sina approve)
- Write `acceptance-tests/specs/finance/receipts-and-credit.feature` (Persian, `@planned`), covering
  everything in design §8. Use the design's example customer shape (a deposit, a cheque line split into
  cheques, a mismatched voucher).
- Pin the HTTP contract here:
  - the customer list and the customer page reads, and the settled/still-owed fields added to the
    pro-forma read;
  - the receipt reference format (opaque) and how a receipt shows its kind;
  - `POST` allocate, move to credit, spend credit, the undos, set aside / bring back, and opening
    credit;
  - the 400/409 problem types, with their Persian wording (§5.3, §5.6, §5.7) and their check order;
  - audit change lines;
  - the accessible names of the list, the page, the tables and each dialog.
- Checkpoint: Sina confirms R5, R8, the cheque split of §5.1 and §5.7. Nothing is built before this.

## Task 2 — QA automates the scenarios (qa-engineer, parallel with Task 3)
- Seed customers' receipts and cheques (including one voucher whose lines and cheques differ),
  pro-formas, terms, approvals and conversions through the API and the testing endpoint. Set "today"
  through `testing/clock`. Allocating, credit, set-asides and the pages go through the UI.

## Task 3 — Backend domain and application (backend-engineer; checkpoint)
- **The customer-account aggregate**, keyed by detail code: set-asides, allocations, moves to credit,
  credit spends, opening credit, each undoable with history.
  - Unit-test the §5.2 amounts as pure functions.
  - Unit-test the §5.3 refusals: over-allocation, over-settling an obligation, a negative balance,
    moving back beyond the balance, setting aside a used receipt, lowering opening credit below what
    is spent, a missing reason, a settlement on a pro-forma settled from another account.
- **Area 1–3 changes (§5.7):** step back, void, a terms change and undoing a conversion are refused
  while an obligation they would take out has an active settlement. Close and delivery re-dating stay
  allowed. The agreement reads settled amounts through a port.
- **The per-customer lock (§5.8)**, taken by every settling write and every write that takes
  obligations out. The integration test: two racing writes, and one always sees the other.
- **Commands and queries:** the §5.3 actions, the customer list (totals and the four flags), the
  customer page, and the pro-forma read with settled and still-owed amounts and the customer-mismatch
  flag.

## Task 4 — Backend infrastructure (backend-engineer)
- A Prisma migration for the account tables, then the repository with its conditional write (area 1's
  pattern), controllers, exception mapping and `make generate-swagger`.
- **Sales-data port:** receipts of all customers since the start date, and of one customer.
  - The Nosa adapter reads the credit lines on `1/103/01/01` and does the cheque grouping of design §2
    and §5.1 (`_CFCDocs`, `cfcd_Type = 0`, same voucher and customer, totals equal → one receipt per
    cheque, else the lines with the mismatch marker). It returns the voucher number, description, and
    the cheque's number, bank and due date.
  - The in-memory source and the seeding endpoint gain receipts and cheques.
- Audit events carry amounts, descriptions and pro-forma numbers as they stood, rendered in Persian,
  `recordType: 'CustomerAccount'`, still hidden from the Factory Manager.

## Task 5 — Frontend (frontend-engineer, after `make sync-api-contract`)
- The «حساب‌های مشتریان» list (in the «مالی» menu) and the «حساب مشتری» page, as design §5.4: the
  receipts table, credit, firm obligations still owed, and history.
- The dialogs:
  - allocate (obligations with their agreed methods, a running total);
  - move to credit;
  - spend credit;
  - undo with a reason;
  - set aside / bring back;
  - opening credit (System Admin only).
- On the pro-forma page, «تسویه‌شده» / «باقی‌مانده» and what settles each firm obligation. The flag
  chips; «در نوسا یافت نشد». Refusals show inside the open dialog.

## Task 6 — Guardrails, review, docs, commit (me)
- `make fix-violations`, then the wip-branch CI run (scoped if `make acceptance-scope` allows), then a
  review step.
- Update the finance CLAUDE.md files, and big picture §9 (area 4 done).

## Task 7 — By hand on staging (me + you)
- Run the receipt reads against the real Nosa:
  - check that voucher 10978 splits into four cheques;
  - check that voucher 11130 shows «مغایرت چک»;
  - compare a customer's receipts with Nosa's ledger screen for that customer.
- Ask the sales accountant how goods settlements and unknown deposits are recorded (for 4b).

## Review focus
- A receipt's amount lowered in Nosa below what is already allocated: it must flag, never go negative
  or block the page.
- Two people allocating the same receipt, or allocating while someone voids the pro-forma: the
  per-customer lock and the version must refuse one of them.
- Moving credit back after part of it was spent elsewhere: limited to the balance, never negative.
- A customer with hundreds of receipts (pro-forma-less customers such as «آقای پناهنده», 127 lines
  since 2026-10-01): one query, a page that still reads well.
- A pro-forma moved to another customer in Nosa after settlement: «مغایرت مشتری», and new settlements
  refused.

## Building the agreed scenarios

The scenarios were agreed on the adoption card and are already written, so Task 1's Gherkin is done:
`acceptance-tests/specs/finance/receipts-and-credit.feature`, tagged `@planned
@task-finance-receipts-credit` on its feature line, with pending steps in
`acceptance-tests/step-definitions/finance/finance-receipts-credit.planned.steps.ts`. Task 1 still
pins the HTTP contract; the refusal names the scenarios use are listed in the spec's "Scenarios"
section. Sina's checkpoint is already passed (confirmed by the technical person). Nothing is
replaced or removed in another feature file.

- **S1 — Contract from the scenarios (Task 1).** Map every refusal the feature shows to its problem
  type, status and Persian text, in the check order. Add the receipt and customer-account entries to
  the shared refusal map rather than defining «پیغام خطای …» steps one by one, and keep «لزوم ذکر
  دلیل», «تغییر توسط کاربر دیگر» and «عدم دسترسی» on their existing definitions.
- **S2 — Real step definitions (Task 2, qa-engineer).** Replace every pending definition in
  `finance-receipts-credit.planned.steps.ts` with real ones in a
  `finance/receipts-and-credit.steps.ts` (Cucumber expressions with `{actor}`, `{actorName}`,
  `{string}` and `{int}` instead of one definition per example row), backed by screenplay tasks and
  questions under `screenplay/finance/`. Seed receipts and cheques through the testing endpoint
  (including the mismatched voucher 540 and the Nosa changes of the «مغایرت دریافت» outline), and
  set "today" and "now" through `testing/clock`. Allocating, moving to credit, spending, undoing,
  setting aside and the pages go through the UI; preconditions go through the API. Then delete the
  `.planned.steps.ts` file.
- **S3 — Area 1–3 steps reused here.** The background and the §5.7 scenarios reuse area 2's and
  area 3's steps (delivery schedule, terms, invoices, conversion, the refusals tried on a pro-forma).
  They must be real (areas 2 and 3 built) before this feature can run; if area 3's planned steps are
  still pending, build them with area 3, not here.
- **S4 — Untag.** Once every scenario passes on the wip-branch CI run (Task 6), remove
  `@planned @task-finance-receipts-credit` from the feature line of `receipts-and-credit.feature`.

Must be finished first: #174

## Pinned contract (Task 1, settled when the build started, 2026-12-21)

Extends areas 0–3's pinned contracts (`2026-12-08-finance-shell.md`, `2026-12-20-finance-proforma-status.md`,
`2026-12-21-finance-settlement-terms.md`, `2026-12-21-finance-invoice-conversion.md`); everything there stands unless
changed here. All under `/api`, roles `FINANCE_ROLES` (opening credit: System Admin only), every other role 403. Dates ISO
`YYYY-MM-DD`, instants ISO 8601, money whole Rials as JSON integers (stored `bigint`; Nosa's `money` rounded to a whole
Rial as area 0 rounds). A customer account is identified by the customer's **detail code** (`"02/1/002"`).

**Receipt references** — opaque to everyone but the adapter, never parsed by a client. Nosa: a ledger line
`ln-<tr_Key>`, a cheque `chq-<cfcd_Key>`. In memory: a line `rcp-<voucherNumber>-<k>` (`k` its 1-based place among the
seeded lines of that voucher, in seed order), a cheque `chq-<voucherNumber>-<chequeNumber>` — so a reseed that changes a
line's amount, date or customer keeps its reference, and a dropped line is gone.

**Values**
- Receipt `kind`: `cheque` «چک» | `cash` «نقد/واریز» (design R2).
- Receipt flags, in this order: `cheque-mismatch` «مغایرت چک» (a line kept because its voucher's cheque lines and the
  customer's cheques in it differ, §5.1) | `receipt-mismatch` «مغایرت دریافت» (it has active allocations or moves to
  credit and Nosa no longer holds it as a receipt, holds it dated before the start date or under another customer, or
  its amount is now below allocated + to credit). When Nosa no longer holds it at all, `inNosa` is false and the label
  reads «مغایرت دریافت — در نوسا یافت نشد».
- Customer-account flags, in this order: `unallocated-receipt` «دریافت تخصیص‌نیافته» (a receipt in Nosa, not set aside,
  unallocated > 0) | `cheque-mismatch` | `receipt-mismatch` | `customer-mismatch` «مغایرت مشتری» (a pro-forma whose
  obligations carry active settlements from an account other than its customer's now — shown on both accounts).
- Pro-forma flags gain, after area 3's: `customer-mismatch` «مغایرت مشتری» (any status).
- `allowedMoves` leaves out `step-back` and `void` while any obligation of the pro-forma has an active settlement.
- **Receipt label** (UI, history, audit): a split cheque «چک <chequeNumber>»; else a line «دریافت سند <voucherNumber>»
  (when the customer has several lines in that voucher, « (<k>)» appended in their order); else (not in Nosa)
  «دریافت <reference>».
- **Obligation title**: its `termTitle`, plus « فاکتور <invoiceNumber>» when it came from an invoice — «پیش‌پرداخت»,
  «قسط 1 فاکتور 10347».

**Amounts** (design §5.2): receipt `allocated` = Σ active allocations; `toCredit` = Σ active moves to credit;
`unallocated` = max(0, amount − allocated − toCredit), 0 when set aside or not in Nosa. Obligation `settled` = Σ active
allocations + Σ active credit spends on it; `stillOwed` = amount − settled. Account `creditBalance` = openingCredit +
Σ active moves in − Σ active spends. `version` = the account's number of writes (0 with no record); a write with several
rows is one write.

**`GET /finance/customer-accounts`** → 200 `{ items: CustomerAccountListItem[] }`, by detail code. Every detail code of a
pro-forma (any status) or a receipt dated on or after the start date, and every detail code with an account record.
`CustomerAccountListItem = { detailCode: string, name: string | null, unallocated: number, creditBalance: number,
firmOutstanding: number /* Σ stillOwed of its active firm obligations (pro-formas whose customer is it now) */, flags:
CustomerAccountFlag[] }`. Reads receipts once for all customers, never per customer.

**`GET /finance/customer-account?detailCode=<code>`** → 200 `CustomerAccountView`, or 404 `customer-account-not-found`
«حساب این مشتری یافت نشد.» when the code is not in the list above.
```
CustomerAccountView = { detailCode, name: string | null, version: number, openingCredit: number, creditBalance: number,
  unallocated: number /* Σ receipts' unallocated */, firmOutstanding: number, flags: CustomerAccountFlag[],
  receipts: ReceiptView[], obligations: AccountObligationView[], settlements: SettlementView[],
  history: AccountEntryView[] }
ReceiptView = { reference, kind: 'cheque' | 'cash', inNosa: boolean,
  date: string | null, voucherNumber: string | null, description: string | null /* null for a split cheque */,
  cheque: { number: string, bank: string | null, dueDate: string } | null /* split cheques only */,
  amount: number | null /* null when not in Nosa */, allocated, toCredit, unallocated: number,
  setAside: { by: string, at: string, reason: string } | null, flags: ReceiptFlag[],
  canAllocate: boolean /* in Nosa as this customer's, not set aside, unallocated > 0 */, canMoveToCredit: boolean /* same */,
  canSetAside: boolean /* in Nosa as this customer's, not set aside, nothing allocated or moved */,
  canBringBack: boolean /* set aside */ }
AccountObligationView = { proformaReference, proformaNumber: string, obligationId, title, amount, dueDate,
  methods: PaymentMethod[], settled: number, stillOwed: number }
SettlementView = { id, kind: 'allocation' | 'credit-move' | 'credit-spend', amount, at, by,
  receipt: ReceiptRefView | null /* allocation, credit-move */, obligation: ObligationRefView | null /* allocation, credit-spend */ }
AccountEntryView = { action: 'allocate' | 'undo-allocation' | 'move-to-credit' | 'undo-credit-move' | 'spend-credit' |
  'undo-credit-spend' | 'set-aside' | 'bring-back' | 'set-opening-credit', by: string /* name as it stood */, at,
  reason: string | null, amount: number | null, receipt: ReceiptRefView | null, obligation: ObligationRefView | null }
ReceiptRefView = { reference, label: string /* the receipt label above */, description: string | null, inNosa: boolean }
ObligationRefView = { proformaReference, proformaNumber: string | null /* null when Nosa no longer holds it */,
  obligationId, title }
```
- `receipts`: the customer's receipts in Nosa now, plus every receipt with an active allocation, move or set-aside of
  this account that Nosa no longer holds as this customer's (read by reference, whatever its customer or date: a moved
  receipt shows its live data, a deleted one `inNosa: false`); by date desc, voucher number desc, cheque number asc;
  not-in-Nosa last.
- `obligations`: every **firm** obligation (active, any `stillOwed`, 0 included) of the pro-formas whose customer is it
  now, plus any obligation with an active settlement of this account; by due date, then pro-forma number, then
  obligation order.
- `settlements`: every active allocation, move to credit and credit spend, newest first. `history`: newest first, one
  entry per row of a write (an allocation of two rows is two entries, same `at`).

**Writes** — all `POST`, → **204**, every body carries `detailCode: string` and `expectedVersion: number`:

| Route | Body adds | Checks, in this order (after the ValidationPipe's 400 `validation-error` and the role's 403) |
|---|---|---|
| `/finance/customer-account/allocations` | `receiptReference: string, rows: [{ proformaReference: string, obligationId: string, amount: integer }]` (≥ 1 row) | A, B, C, D, rows (R), Z, `receipt-amount-exceeded`, `obligation-amount-exceeded` |
| `/finance/customer-account/credit-moves` | `receiptReference, amount: integer` | A, B, C, D, Z, `receipt-amount-exceeded` |
| `/finance/customer-account/credit-spends` | `rows: [{ proformaReference, obligationId, amount }]` (≥ 1) | A, B, R, Z, `credit-balance-exceeded`, `obligation-amount-exceeded` |
| `/finance/customer-account/allocation-undo` | `allocationId: string, reason?: string` | A, B, S, N |
| `/finance/customer-account/credit-spend-undo` | `creditSpendId, reason?` | A, B, S, N |
| `/finance/customer-account/credit-move-undo` | `creditMoveId, reason?` | A, B, S, N, `credit-already-spent` |
| `/finance/customer-account/set-asides` | `receiptReference, reason?` | A, B, C, `receipt-has-settlements`, `receipt-already-set-aside`, N |
| `/finance/customer-account/bring-backs` | `receiptReference, reason?` | A, B, `receipt-not-set-aside`, N |
| `/finance/customer-account/opening-credit` (System Admin) | `amount: integer ≥ 0, reason?` | A, B, N, `credit-balance-negative` |

- A: 404 `customer-account-not-found`. B: 409 `customer-account-changed` «این حساب را کاربر دیگری تغییر داده است؛ دوباره
  ببینید.» (stale `expectedVersion`, or a lost race). C: 404 `receipt-not-found` «این دریافت در حساب این مشتری یافت
  نشد.» (not among this customer's receipts in Nosa now). D: 400 `receipt-set-aside` «این دریافت خارج از فرآیند فروش
  است.»
- R, per row in order: 404 `proforma-not-found` (area 1's); 404 `obligation-not-found` «این تعهد در این پیش‌فاکتور
  یافت نشد.»; 400 `obligation-of-another-customer` «این تعهد متعلق به مشتری دیگری است.» (the pro-forma's customer in
  Nosa now is not `detailCode`); 400 `obligation-not-firm` «فقط تعهد قطعی فعال تسویه می شود.» (a forecast, or out);
  400 `proforma-settled-from-another-account` «این پیش‌فاکتور تسویه‌هایی از حساب مشتری دیگری دارد؛ ابتدا آن‌ها را
  برگردانید.»
- Z: 400 `settlement-amount-zero` «مبلغ باید بیشتر از صفر باشد.» (any amount ≤ 0; a 0 is not a validation error).
- 400 `receipt-amount-exceeded` «مبلغ بیش از مانده این دریافت است.» (total > unallocated); 400
  `obligation-amount-exceeded` «مبلغ بیش از باقی‌مانده این تعهد است.» (rows on one obligation summed > stillOwed); 400
  `credit-balance-exceeded` «مبلغ بیش از اعتبار حساب مشتری است.»
- S: 404 `settlement-not-found` «این تسویه یافت نشد.»; 400 `settlement-already-undone` «این تسویه قبلاً برگشته است.»
- N: 400 `proforma-move-reason-required` «دلیل را بنویسید.» (area 1's, reused; reason trimmed, 1–500; >500 is a
  validation error).
- 400 `credit-already-spent` «این اعتبار خرج شده است؛ ابتدا مصرف آن را برگردانید.» (the move's amount > the balance
  now). 400 `receipt-has-settlements` «از این دریافت تخصیص یا انتقال به اعتبار ثبت شده است؛ ابتدا آن را برگردانید.»
  400 `receipt-already-set-aside` «این دریافت پیش‌تر از فرآیند فروش خارج شده است.» 400 `receipt-not-set-aside` «این
  دریافت خارج از فرآیند فروش نیست.» 400 `credit-balance-negative` «با این مبلغ اعتبار حساب مشتری منفی می شود.»

**Changed refusals of areas 1–3** (design §5.7) — 409 `obligation-settled` «این تعهد تسویه شده است؛ ابتدا تخصیص‌های آن
را برگردانید.», extension `obligations: string[]` (the settled obligations' titles):
- a move `step-back` / `void`: right after `proforma-move-not-allowed` (before `proforma-has-converted-invoices`);
- `PUT …/settlement-terms` while approved: right after `settlement-not-editable` (before
  `settlement-terms-locked-by-conversion`);
- `POST …/conversion-undo` when one of its firm obligations is settled: right after `proforma-not-approved`.
Close and delivery saves stay allowed.

**Locking (§5.8)** — every write above, and every area 1–3 write that takes obligations out (step back, void, a terms
save, a conversion undo), takes a transaction-scoped Postgres advisory lock keyed by the customer's detail code (the
pro-forma's customer in Nosa at that moment; none when it has no detail code) before its checks; a settlement on a
pro-forma also locks its current customer when that differs from `detailCode`, codes locked in sorted order.

**`GET /finance/proformas/:reference`** — `ObligationView` gains `settled: number | null` and `stillOwed: number | null`
(numbers for firm obligations, `null` for forecasts) and `settlements: ObligationSettlementView[]` (active, oldest first;
`[]` for forecasts): `ObligationSettlementView = { id, kind: 'allocation' | 'credit-spend', amount, accountDetailCode,
receipt: ReceiptRefView | null /* allocation */ }`. `flags` may hold `customer-mismatch` (list too).

**Audit log** — `recordType: 'CustomerAccount'` «حساب مشتری», subject «<name> (<detailCode>)», System Admin only (as
`Proforma`). Actions: `ReceiptAllocated` «تخصیص دریافت», `AllocationUndone` «برگشت تخصیص», `MovedToCredit` «انتقال به
اعتبار», `CreditMoveUndone` «برگشت انتقال به اعتبار», `CreditSpent` «خرج اعتبار», `CreditSpendUndone` «برگشت خرج
اعتبار», `ReceiptSetAside` «خارج کردن از فرآیند فروش», `ReceiptBroughtBack` «بازگرداندن به فرآیند فروش»,
`OpeningCreditSet` «ثبت اعتبار اولیه». One entry per write. Change lines (values as they stood, Latin digits, amounts
grouped): `receipt` «دریافت» («دریافت سند 520 (واریز به ملی 6007)»), `allocations` «تخصیص» («پیش‌پرداخت پیش‌فاکتور
1405090801: 13,000,000؛ …»), `obligation` «تعهد», `amount` «مبلغ», `openingCredit` «اعتبار اولیه» (old → new), `reason`
«دلیل» (when given).

**UI markup contract** (the frontend may deviate only with a reason in its report)
- Menu «مالی › حساب‌های مشتریان», route `/finance/customer-accounts`, `<h1>` «حساب‌های مشتریان», table «حساب‌های مشتریان»:
  «کد تفصیلی», «مشتری» (a link to the page, its text the name, or the code when no name), «دریافت تخصیص‌نیافته»,
  «اعتبار حساب», «تعهد قطعی باقی‌مانده», «هشدار» (labels joined «، », «-» when none). Empty: «حسابی یافت نشد.»
- Page `/finance/customer-accounts/:detailCode`, `<h1>` «حساب مشتری <name> (<detailCode>)». A `<dl>`: «اعتبار حساب
  (ریال)», «اعتبار اولیه (ریال)», «دریافت تخصیص‌نیافته (ریال)», «تعهد قطعی باقی‌مانده (ریال)». Buttons «تسویه از
  اعتبار» and (System Admin only) «ثبت اعتبار اولیه». A region «هشدارها» when flagged.
- `<section>` «دریافت‌ها» (`<h2>`), table «دریافت‌ها»: «تاریخ», «نوع», «شرح», «سند», «شماره چک», «بانک», «سررسید چک»,
  «مبلغ», «تخصیص‌یافته», «به اعتبار», «مانده», «وضعیت» («خارج از فرآیند فروش» or «-»), «هشدار» (labels joined «، »,
  «-»), «اقدامات». Missing values «-»; a receipt not in Nosa shows «<reference> (در نوسا یافت نشد)» as «شرح». Buttons
  (when allowed): «تخصیص <label>», «انتقال <label> به اعتبار», «خارج کردن <label> از فرآیند فروش», «بازگرداندن <label>
  به فرآیند فروش». Empty: «دریافتی از تاریخ شروع ثبت نشده است.»
- `<section>` «تعهدات قطعی», table «تعهدات قطعی»: «پیش‌فاکتور», «تعهد», «مبلغ», «سررسید», «روش پرداخت», «تسویه‌شده»,
  «باقی‌مانده». Empty: «تعهد قطعی‌ای ندارد.»
- `<section>` «تسویه‌های فعال», table «تسویه‌های فعال»: «تسویه», «مبلغ», «اقدامات». «تسویه» reads «تخصیص <receipt> به
  <title> پیش‌فاکتور <n>» / «انتقال <receipt> به اعتبار» / «خرج اعتبار برای <title> پیش‌فاکتور <n>»; its button
  «برگشت <that text>». Empty: «تسویه فعالی ندارد.»
- `<section>` «سابقه», table «سابقه»: «کاربر», «تاریخ و زمان» (Jalali `yyyy/MM/dd HH:mm`, Tehran), «تغییر», «دلیل» («-»).
  «تغییر»: «تخصیص <receipt> به <title> پیش‌فاکتور <n>: <amount>», «برگشت تخصیص …: <amount>», «انتقال <receipt> به
  اعتبار: <amount>», «برگشت انتقال <receipt> به اعتبار: <amount>», «خرج اعتبار برای <title> پیش‌فاکتور <n>: <amount>»,
  «برگشت خرج اعتبار برای …: <amount>», «خارج کردن <receipt> از فرآیند فروش», «بازگرداندن <receipt> به فرآیند فروش»,
  «ثبت اعتبار اولیه: <amount>»; amounts grouped «13,000,000».
- Dialogs (refusals in the open dialog's alert; on 409 `customer-account-changed` the page re-reads):
  - «تخصیص <label>»: a `<dl>` «مانده دریافت (ریال)»; a table «تعهدات قابل تخصیص» («پیش‌فاکتور», «تعهد», «سررسید»,
    «باقی‌مانده», «روش پرداخت», «مبلغ») — the active firm obligations of the customer's pro-formas with stillOwed > 0,
    by due date then pro-forma number — each row an input «مبلغ <title> پیش‌فاکتور <n>» (empty = not sent); a live
    «جمع (ریال)»; «ثبت» / «انصراف». Methods shown, never enforced (R11).
  - «انتقال <label> به اعتبار»: input «مبلغ (ریال)» (opens with the unallocated amount); «ثبت» / «انصراف».
  - «تسویه از اعتبار»: a `<dl>` «اعتبار حساب (ریال)»; the same table and inputs; «جمع (ریال)»; «ثبت» / «انصراف».
  - The undo dialogs, named as their button («برگشت …»); «خارج کردن <label> از فرآیند فروش»; «بازگرداندن <label> به
    فرآیند فروش»: a textarea «دلیل», «ثبت» / «انصراف».
  - «ثبت اعتبار اولیه»: input «اعتبار اولیه (ریال)» (opens with the current one), textarea «دلیل», «ثبت» / «انصراف».
- Pro-forma page: the «تعهدات» table gains «تسویه‌شده» and «باقی‌مانده» after «فاکتور» («-» for forecasts); after it,
  one table per firm obligation with an active settlement, named «تسویه‌های <title>», columns «از» («<receipt label>
  (<description>)» or the label alone without one, or «اعتبار حساب مشتری») and «مبلغ». Flag label «مغایرت مشتری».
  The facts `<dl>` may link the customer's account. Audit-log labels for the record type, nine actions and six keys.

**Seeding** — `POST /testing/finance/receipts` → 204, `{ receipts: [{ voucherNumber: string, date: string, customer: {
detailCode: string, name: string }, description: string | null, amount: number }], cheques: [{ voucherNumber: string,
number: string, bank: string | null, dueDate: string, detailCode: string, amount: number }] }` replaces every held
receipt line and cheque (the finance test reset clears them). A cheque's received date is its voucher's date (the date
of that voucher's lines); the in-memory source groups per (voucher, customer) exactly as §5.1 says. A pro-forma's customer
changes by reseeding `POST /testing/finance/proformas` with the same list and order (references stable).

**Nosa** (by hand on staging): credit lines on `_Accs.acc_Code = '1/103/01/01'`, customer `tr_Det1Key` → `_Dets`, date
`_Arts.art_Date >= @start`, voucher `art_Num`, amount `tr_Cre`, description `tr_Desc`; cheques `_CFCDocs` with
`cfcd_Type = 0` on a debit line of the same voucher (`tr_CFCDocKey`), number `cfcd_Num`, due `cfcd_Date`, amount
`cfcd_Amount`, bank as the table holds it. Three reads on the port: all customers since the start, one customer since the
start, and by references (any date, any customer — for `receipt-mismatch`).
