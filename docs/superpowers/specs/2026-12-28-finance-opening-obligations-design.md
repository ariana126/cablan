# Finance: opening obligations («تعهد اولیه») — design

- **Date:** 2026-12-28
- **Status:** Agreed with the stakeholder on the proposal card, 2026-12-28. Technical calls are mine (§6).
- **Plan:** [2026-12-28-finance-opening-obligations.md](../plans/2026-12-28-finance-opening-obligations.md)
- **Builds on:** area 4, receipts and credit
  ([design](2026-12-21-finance-receipts-credit-design.md)), the obligation sources of area 3
  ([design](2026-12-21-finance-invoice-conversion-design.md)) and area 3b
  ([design](2026-12-22-finance-invoices-without-proforma-design.md)), area 6's sales plan
  ([design](2026-12-22-finance-sales-cash-plan-design.md)) and area 8's statement and follow-ups
  ([design](2026-12-22-finance-follow-up-design.md)).
- **Roadmap:** the big picture's area 9 (go-live) lists "entering remaining pre-start obligations and opening
  credit once". Opening credit was built with area 4; this task brings the obligations half, as a feature the
  System Admin can use at any time, not a one-off load.

## 1. Intent and why

Some customers still owe money from accounts that pre-date finance's start date. Nothing in Cablan holds that
debt today: finance only knows obligations that come from a pro-forma (areas 2–3) or from an invoice's own terms
(area 3b), both dated from the start date on. So a new receipt can't be allocated to the old debt, and the debt
shows in no "still owed", no statement, no sales plan and no follow-up.

Opening credit («اعتبار اولیه») already covers the other direction: money the customer had with the company
before the start date. The stakeholder asked for "a button like «ثبت اعتبار اولیه», for an opening obligation".

## 2. What was agreed (the card, in English)

- On the customer's account page, beside «ثبت اعتبار اولیه», a new button **«ثبت تعهد اولیه»**, seen and usable by
  the **System Admin (مدیرعامل) alone**.
- Its dialog takes **one or more rows, each an amount and a due date**, one **required reason**, and shows the
  rows' total.
- On «ثبت», **each row becomes a separate firm obligation** with no pro-forma behind it; where a pro-forma
  number would show, it reads **«حساب قبلی»**, and its title is **«تعهد اولیه»**.
- It behaves like every other firm obligation: it counts in «صورت‌حساب تعهدات» and «تعهد قطعی باقی‌مانده», comes
  up on its due date in «تراز فروش» and the follow-ups, and receipts and the customer's credit can be allocated
  to it.
- The System Admin can **undo** an opening obligation recorded by mistake, with a reason, but **not while anything
  settles it**: that settlement must be undone first.
- Every recording and undo stays in the account's history with the user's name and the reason.
- An amount of 0 is refused.

The scenarios are the rule added to `receipts-and-credit.feature` (see [Scenarios](#scenarios)).

## 3. Goals, non-goals, anti-goals

**Goals**
- Record a customer's pre-start debt as firm obligations, several at once with their own due dates.
- Settle them exactly like any firm obligation: allocation from a receipt, spend of credit, undo of either.
- Show them wherever firm obligations show: the account's obligations, statement and totals, the customer list's
  «تعهد قطعی باقی‌مانده», the sales plan and the follow-ups.
- Undo one, with a reason, while nothing settles it.

**Non-goals**
- Changing an opening obligation's amount or date in place. Undo it and record a new one.
- Linking an opening obligation to an old pro-forma or invoice from before the start date (area 9 may).
- Any role but the System Admin recording or undoing one.
- A bulk import (a file, a sheet).
- Reaching the page of a customer finance does not know at all (no document since the start date, no record):
  the button lives on the account page, which needs the customer to be known (§8).

**Anti-goals**
- **A debt owed twice, or settled beyond its amount.** The same invariants as every firm obligation.
- **An obligation with a settlement leaving the totals.** Undo is refused while anything settles it
  (finance's rule "an obligation with an active settlement never goes out").
- **Deleting anything.** An undone opening obligation is kept, marked undone, as finance keeps everything.
- **Money created out of nothing**: an opening obligation creates debt, never credit.

## 4. The rules in detail

### 4.1 Recording

- **Who:** the System Admin only (`Role.SystemAdmin`, as `POST customer-account/opening-credit`). Others get 403,
  the suite's «عدم دسترسی».
- **Input:** the account (`detailCode`), the version the page read, one or more rows `{ amount, dueDate }`, and a
  reason.
- **Checks, in this order** (finance's order: version, what is named, then reason and amounts):
  1. the version (`customer-account-changed`, 409);
  2. the reason, required and not blank (`proforma-move-reason-required`, 400, «دلیل را بنویسید.», the shared
     reason refusal);
  3. every amount above 0 (`opening-obligation-amount-zero`, 400, new).
- **Due date:** any calendar date. An old debt may already be overdue, so a date before today or before the start
  date is accepted; it then shows as overdue («سررسیدگذشته»).
- **Effect:** one write, one version, one event, one history entry per row. Each row becomes an **active firm**
  opening obligation of that account, with its own id, amount and due date and the recording's who/when/reason.

### 4.2 Settling

- An opening obligation is named by its id on its own account. An allocation or a credit spend row may name one
  instead of a pro-forma's or an invoice's obligation.
- The same checks as any row (area 4 R3): it exists on this account, it is active, the amount above 0 and within
  what it still owes, the total within the receipt's unallocated amount or the credit balance.
- Only its own account settles it. A row naming an opening obligation the account does not hold is
  `opening-obligation-not-found` (404, new).
- Undoing an allocation or a spend on it is the existing undo, unchanged.
- No sales return, close or void ever touches one: they work on pro-formas' and invoices' obligations only.

### 4.3 Undoing

- **Who:** the System Admin only.
- **Input:** the account, the version, the opening obligation's id, a reason.
- **Checks, in this order:**
  1. the version (409 `customer-account-changed`);
  2. the opening obligation on this account (404 `opening-obligation-not-found`);
  3. not undone already (400 `opening-obligation-already-undone`, new);
  4. the reason (400 `proforma-move-reason-required`);
  5. nothing active settles it (409 `obligation-settled`, the existing «این تعهد تسویه شده است؛ ابتدا
     تخصیص‌های آن را برگردانید.»).
- **Effect:** marked undone with who/when/reason/version, kept. It leaves every list and total. It never becomes
  active again.

### 4.4 Where it shows

| Place | How |
|---|---|
| Account page, «صورت‌حساب تعهدات» | a firm row: pro-forma column «حساب قبلی», title «تعهد اولیه», methods «—», its due date, settled, still owed and state as any row |
| Account page, the firm obligations (the allocate and spend dialogs) | the same, ordered by due date with the rest |
| Account page, «تعهد قطعی باقی‌مانده» and «جمع تعهدات» | counted |
| Account page, «تسویه‌های فعال» and «سابقه» | its settlements name it «تعهد اولیه حساب قبلی» with its due date |
| Account page, the statement row's action | «برگشت تعهد اولیه», for the System Admin, while nothing settles it |
| Customer list | in «تعهد قطعی باقی‌مانده»; an account with one is listed (every account with a record is) |
| «تراز فروش» (area 6) | a firm entry on its due date, or an `overdue-firm` decision once overdue, titled «تعهد اولیه», with its customer and neither a pro-forma nor an invoice |
| Follow-ups (area 8) | as any firm obligation: overdue ones are followed up |
| Audit log | two new actions on `CustomerAccount`: «ثبت تعهد اولیه» and «برگشت تعهد اولیه» |

## 5. Approaches

Where the opening obligations live decides how their one hard rule — never undone while settled — is kept.

- **A. Inside the `CustomerAccount` aggregate (chosen).** The account already holds the opening credit, every
  settlement and the history. An opening obligation is the customer's, never a document's, so it has no other
  natural home. Kept here, "never undone while settled" and "never settled beyond its amount" are checked
  against the account's own settlements in one aggregate and one transaction: no cross-aggregate rule, no new
  lock. It also means nothing but the account can settle one, which is exactly the rule.
  - Cost: the aggregate grows by one child list, and `ObligationSource` gains a third document kind, which every
    `switch` on it must handle.
- **B. A new aggregate per customer, `OpeningAgreement`**, like area 3b's `InvoiceAgreement`. It would fit the
  "document with obligations" shape the readers already join, but the undo rule would then cross two aggregates
  and need the customer's lock on both sides, as areas 1–3 do with the account. More moving parts for no gain:
  nothing else ever settles these obligations.
  - Rejected.
- **C. A synthetic "invoice" with its own terms** (reuse area 3b's tables with a fake reference). No new source
  kind, but it would store something that pretends to be a Nosa document, break "a reference is opaque, Nosa's
  key", and mix pre-start debt into the list of invoices without a pro-forma.
  - Rejected.

## 6. Technical decisions

| # | Decision | Why |
|---|---|---|
| T1 | Approach A: `CustomerAccount` holds `OpeningObligation`s (id, amount, due date, recorded act, undo act or `null`). | §5. |
| T2 | `ObligationSource.document` becomes `'proforma' \| 'invoice' \| 'opening'`; an opening obligation's source is `{ document: 'opening', reference: <its account's detail code> }`. | One seam the readers already switch on (`accountObligations`, `settledOn`, the write's `targets`). The detail code as reference keeps `SettledObligations` grouping by `source.reference` working. |
| T3 | A write's row target for an opening obligation is built from the account loaded under the customer's lock; its `settled` is `SettledObligations.underLock` of that account's own active settlements on it. | Only its account settles it, so the account is the complete set; no other read is needed. |
| T4 | New table `customer_account_opening_obligation`; `customer_account_settlement` and `customer_account_entry` gain a nullable `opening_obligation_id` (FK, `onDelete: Restrict`); the settlement's CHECK becomes "at most one of the three obligation pairs". | Additive migration, no existing row changes. Matches how area 3b added `invoice_obligation_id`. |
| T5 | Two new history actions, `record-opening-obligation` (one per row, with amount) and `undo-opening-obligation`; two new events, `OpeningObligationsRecorded` and `OpeningObligationUndone`. | Finance's "one write, one version, one event; one entry per row". |
| T6 | New problem types: `opening-obligation-amount-zero` (400, «مبلغ هر تعهد اولیه باید بیشتر از صفر باشد.»), `opening-obligation-not-found` (404, «این تعهد اولیه یافت نشد.»), `opening-obligation-already-undone` (400, «این تعهد اولیه قبلاً برگشته است.»). Reused: `proforma-move-reason-required`, `customer-account-changed`, `obligation-settled`. | The amount refusal is the scenario's «مبلغ تعهد صفر»; the rest follow finance's existing wording. |
| T7 | HTTP: `POST /finance/customer-account/opening-obligations` and `POST /finance/customer-account/opening-obligation-undo`, both `@Roles(Role.SystemAdmin)`, 204. A settlement row gains `opening: true` as its third way to name an obligation. Every obligation reference in the views gains a required `opening: boolean` and `openingDueDate: string | null`, the date its settlements and history lines show, also once it is undone. | Same shape as `opening-credit` and the other undo routes; the detail code stays in the body (it holds «/»). |
| T8 | Statement rows of opening obligations are always `counted: true`: no Nosa document can move or vanish under them. | They hold nothing from Nosa. |
| T9 | `SalesStanding` gains `openings` (per account: customer and its active opening obligations with still owed); `salesPlan()` places each as an invoice's obligation with no flags is placed: `firm` on its due date, or `overdue-firm` once overdue. `followUps()` takes them from the same reading. | "`salesPlan()` alone decides what counts"; both pages read one standing. |
| T10 | The undo button sits on the statement's row of an opening obligation; the frontend shows it to the System Admin when `opening` is true and `settled` is 0, as it already decides «ثبت اعتبار اولیه» by role. No new `can…` field. | The statement is otherwise read-only; this is the one row the System Admin owns. The server refuses all the same. |
| T11 | The due-date input reuses the Jalali date field of the invoice-terms dialog (area 3b's fixed date). | Same control, same parsing. |

**Design checklist answers.**
- *Dependency direction:* every check runs in finance's domain, inside the account; nothing downstream.
- *Locks:* recording takes the customer's lock like every account write (`writeOnAccount`), though it touches no
  other record; settling already does; undoing does, so a racing allocation and undo serialise.
- *Reads over growing tables:* the account reader already loads an account's children in one snapshot; the new
  list joins the same load. The sales standing's `customerAccounts.all()` brings them for every account.
- *Records in use:* nothing outside the account references an opening obligation; what protects it is an active
  settlement (finance's rule). No `DependentsProbe`, no System Admin exception.
- *Audit:* no new record type (`CustomerAccount` is listed in `audit-visibility.ts`); the two new actions need
  their labels in the frontend's audit log.
- *ADR:* none — a new obligation source inside the finance module, no architectural change.

## 7. Decided by the technical person

None.

## 8. Left to the builder, and open

- Names of classes, files, columns beyond those pinned in the plan's contract; the dialog's markup within
  `cablan-design-system` (the existing `AccountAmountDialog` and the invoice-terms dialog are the models).
- **Open (outside this task):** a customer with only pre-start debt and no document or record since the start
  date has no account page to press the button on. Their first receipt or pro-forma makes them known. Area 9
  (go-live) may bring a way to open any customer's account.

## Scenarios

The agreed scenarios are in
[receipts-and-credit.feature](../../../acceptance-tests/specs/finance/receipts-and-credit.feature), the last rule,
tagged `@planned @task-finance-opening-obligations`.

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/receipts-and-credit.feature | rule | "تعهد اولیه بدهی مشتری از پیش از تاریخ شروع است که فقط مدیرعامل آن را با ذکر دلیل، در یک یا چند مبلغ هر یک با سررسید خود، ثبت می کند و تا تسویه نشده با ذکر دلیل برمی گرداند" | new | - | - |
