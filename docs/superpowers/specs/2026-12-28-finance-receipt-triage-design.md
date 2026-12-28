# Finance: receipt triage («دریافت پرداخت») — design

Date: 2026-12-28 · Task: `finance-receipt-triage` · Plan:
[the implementation plan](../plans/2026-12-28-finance-receipt-triage.md)

## Intent and why

Today every receipt that Nosa records on a customer's detail account (a credit line on «حسابهای دریافتنی تجاری»
`1/103/01/01`, with the cheques that entered the hand in the same voucher) shows up in finance at once. The sales
accountant, the sales manager and the System Admin see it on the customer's account and decide for themselves when
it isn't sales money («خارج از فرآیند فروش», area 4, R6).

The business wants that call made once, by one person: the **treasurer** («خزانه‌دار», Mohammad). The treasurer
works through each day's customer receipts on a new page, «دریافت پرداخت», and either **allocates each row to sales**
(«تخصیص به فروش») or **sets it aside** with a reason («کنار گذاشتن»). Sales sees and works only on receipts allocated
to sales. Only sales exists today; other departments may later become targets of the same triage.

## Goals

- A new role, `treasurer` («خزانه‌دار»). In finance it reaches only the «دریافت پرداخت» page and its writes, and it
  reaches nothing outside finance. Its home page has one shortcut, «مالی › دریافت پرداخت».
- The page lists every customer receipt from the finance start date, one row per receipt as the customer account
  shows it today: a cash/transfer line or each cheque on its own. Each row is in one of three states: «منتظر تصمیم»
  (pending), «تخصیص‌یافته به فروش» (allocated to sales), «کنارگذاشته» (set aside). The page opens on the pending
  rows, and the state and the receipt date filter it.
- The treasurer allocates a row to sales, or sets it aside with a reason. The decision can change: a set-aside row
  can be allocated to sales at any time, with a reason; a row allocated to sales can be set aside, with a reason,
  only while sales hasn't allocated anything from it or moved anything of it to credit.
- Each decision keeps who, when and why, shown as the receipt's history on the page.
- The System Admin can do everything the treasurer does.
- **Everywhere in sales** (customer account, customer accounts list, «تراز فروش», follow-ups, the cheque list, the
  statement, the pro-forma and invoice pages' allocation dialogs) only receipts allocated to sales exist. Allocating
  from, or moving to credit from, a receipt that isn't allocated to sales is refused.
- Sales loses «خارج کردن از فرآیند فروش» and «بازگرداندن به فرآیند فروش».
- Once, at go-live: receipts with an active allocation or credit move become allocated to sales; receipts set aside
  today become set aside with their reason; everything else is pending.

## Non-goals

- Other target departments. The state has one target, sales. The model leaves room for more (see decisions).
- Money that Nosa books to accounts other than the receivables account (loans, partners' deposits, lines without a
  detail account). The page shows customer receipts only, the same reading of Nosa as today.
- Payments out of the company. «دریافت پرداخت» is the business's name for the page; it shows receipts only.
- Bulk decisions (choosing several rows at once). One row, one decision. A later task can add it.
- Notifications to sales when a receipt is allocated to them.

## Anti-goals

- **A receipt that sales already used must never disappear from sales**, or have its settlements orphaned. Hence the
  one-time migration, and the refusal to set aside a used receipt.
- **The treasurer must not see customer accounts, pro-formas, invoices, the sales plan, follow-ups or cheques.** Their
  page shows only the receipt's own Nosa facts and its triage state.
- Nothing from Nosa is stored (finance's rule). A decision stores the receipt's reference only.

## Constraints

- Finance's rules in `backend/src/modules/finance/CLAUDE.md` hold: references are opaque and saved by the key the
  source answered with; one write, one version, one event; the customer's advisory lock around everything that
  settles or unsettles; reading never writes; nothing is deleted; a list read never asks Nosa per row.
- The Nosa adapter is not changed: the page reads the same `SalesDocuments` receipts the customer accounts list
  reads today (one query for all customers from the start date).
- The page is a phone-first list page (`app-page-header` + `app-data-sheet`, stacked cards under 40rem), like
  `finance/cheques`.

## The domain

**Ubiquitous language.** «دریافت» a receipt (row). «تعیین تکلیف» triage. «منتظر تصمیم» pending. «تخصیص به فروش» /
«تخصیص‌یافته به فروش» allocate to / allocated to sales. «کنار گذاشتن» / «کنارگذاشته» set aside. «خزانه‌دار» treasurer.
In code: `ReceiptTriage`, `TriageDecision` with kind `to-sales` | `set-aside`, state `pending` | `to-sales` |
`set-aside`.

Note the words: «تخصیص» already means allocating a receipt's amount to an obligation. On the page and in code the
treasurer's act is always «تخصیص به فروش» / `allocateToSales`, never bare «تخصیص», so the two never mix.

**Where it lives.** A receipt's triage is part of the customer's `CustomerAccount` aggregate, because its central
invariant is the account's: *a receipt allocated to sales can be set aside only while it has no active settlement
or credit move* and *nothing is allocated or moved to credit from a receipt that isn't allocated to sales*. Both
sides must commit under the same version and the same customer lock, or a race lets sales allocate from a receipt
the treasurer is setting aside. This is exactly where the area-4 `SetAside` entity lives today, and the new entity
replaces it.

**The entity.** `TriageDecision` (local entity of the account, never deleted): `id`, `receiptReference`, `kind`
(`to-sales` | `set-aside`), `act` (`by`, `at`, `reason: string | null`, `version`). A receipt's state is its latest
decision's kind, or `pending` when it has none. Rules, all in the aggregate:

| Command | Allowed from | Reason | Refused with |
|---|---|---|---|
| `allocateToSales(receipt)` | pending | none | `receipt-already-to-sales` (409) when already to sales |
| `allocateToSales(receipt, reason)` | set-aside | required | `ReasonRequired` (400 `proforma-move-reason-required`) without a reason |
| `setAsideReceipt(receipt, reason)` | pending, to-sales | required | `ReasonRequired` (400); `receipt-has-settlements` (400) when to-sales with an active settlement or credit move; `receipt-already-set-aside` (409) when already set aside |

A missing reason is refused after the state checks, as finance's other refusals are, with the module's existing
`ReasonRequired`, which the scenarios' «لزوم ذکر دلیل» already reads (area 4's set-aside used it too). The existing
`receipt-has-settlements` («دریافت دارای تخصیص») is reused. Allocating or moving to credit from a receipt not to sales is refused with a new
`receipt-not-to-sales` (400) «دریافت به فروش تخصیص نیافته», which replaces `receipt-set-aside`
(«دریافت خارج از فرآیند فروش») in `allocate` and `moveToCredit` and everywhere `assertNotSetAside` is used.

Each write raises one event: `ReceiptAllocatedToSales`, `ReceiptSetAside` (kept name, new payload with the prior
state). The audit log (System Admin only, `audit-visibility.ts`) records them like the account's other events.

A customer who has no account record yet gets one on the first triage write, as on any first write of area 4
(an account starts at version 0 with nothing on it).

**Reading.** `receiptStateOf(reference)` on the account. Every sales read (customer account, accounts list,
`sales-standing.ts` for plan and follow-ups, cheque list, statement, pro-forma and invoice candidates) keeps only
receipts whose state is `to-sales`: one filter at the reading of receipts, so no total, flag or list can disagree.
The account list's "customer with a pro-forma or a receipt" counts only receipts to sales. The triage page reads all
receipts from the start date with their states, from one Nosa read plus one read of all decisions.

A receipt that Nosa later changes or drops keeps its decision; area 4's mismatch flags still show in sales. A
receipt that moves to another detail code in Nosa is pending again on the new customer's account (decisions are
per account, as all of area 4's records are), and the old account's decision stays as history.

**History.** The page's history of one receipt lists its decisions, newest first: user, Tehran date and time, the
change («تخصیص به فروش» / «کنار گذاشتن»), the reason or «-».

## Approaches

- **A. A triage decision per receipt inside `CustomerAccount`, replacing `SetAside` (chosen).** One aggregate holds
  both the triage and the settlements, so the two invariants above are checked in one transaction under the
  customer's lock that every settling write already takes. The area-4 `SetAside` concept is the same idea with two
  states; generalising it removes the duplicate notion instead of keeping both. Cost: a data migration of the
  set-aside table into the new one, and touching every reader that asked `isSetAside`.
- **B. A separate `ReceiptTriage` aggregate per receipt (or per day).** Clean page-level ownership and no contention
  with the account. But the invariant spans it and the account: sales allocating while the treasurer sets aside would
  need eventual consistency or a cross-aggregate transaction with both locks, and every sales read would join two
  aggregates. Vernon's "ask whose job it is": keeping the receipt consistent with its settlements is the same
  moment's job, so it belongs in one boundary. Rejected.
- **C. Keep `SetAside` as is and add an "allocated to sales" flag beside it.** Smallest change, but two records
  describe one decision, «خارج از فرآیند فروش» and «کنارگذاشته» would be two names for one thing, and the history
  would have to merge two tables. Rejected.

## Technical decisions

1. **Approach A**, above.
2. **New role `treasurer`** in `Role` (`backend/src/framework/domain/role.ts`), labelled «خزانه‌دار» in
   `frontend/src/app/core/i18n/role-labels.ts` and the user form. A new list `RECEIPT_TRIAGE_ROLES =
   [SystemAdmin, Treasurer]` names the triage routes. `FINANCE_ROLES` stays the sales side's list and doesn't get
   the treasurer, so every existing finance route keeps refusing them with no change. The root `CLAUDE.md` line
   about finance roles is updated.
3. **Routes** (`CustomerAccountController` stays sales'; a new `ReceiptTriageController`, all `@Roles(...RECEIPT_
   TRIAGE_ROLES)`): `GET /api/finance/receipt-triage?state=&date=` (rows with state, the decision's reason, and the
   detail code and customer name to address writes), `GET /api/finance/receipt-triage/history?detailCode=&receipt=`,
   `POST /api/finance/receipt-triage/to-sales` and `POST /api/finance/receipt-triage/set-aside` with `{ detailCode,
   receipt, reason?, version }`. The detail code travels in the body or query (it holds «/»). The version is the
   account's, as for every account write; a stale one is `customer-account-changed` (409).
4. **The page's list read** is one Nosa read of all receipts from the start date (the existing one behind the
   accounts list) and one database read of all decisions. Filtering by state and date happens in the handler.
   Default state filter is pending, with no date limit; the pending total («N ردیف، X ریال») is of the rows shown.
5. **Migration (one Prisma migration, additive).** New table `customer_account_receipt_decision` (model
   `CustomerAccountReceiptDecision`: `id`, `detail_code` → `customer_account`, `position` unique per account,
   `receipt_reference`, `kind` `'to-sales' | 'set-aside'` under a CHECK, `by_user_id`, `by_name`, `made_at`,
   `reason` nullable, `version`). Per account, in the order of the old rows' acts, it copies every
   `customer_account_set_aside` row as a `set-aside` decision (its act), and each brought-back one also as a
   `to-sales` decision with the bring-back act. Then, for every `(detail_code, receipt_reference)` with an
   `allocation` or `credit-move` row of `customer_account_settlement` that isn't undone, and no decision yet, it
   inserts a `to-sales` decision whose act is the earliest such row's author, time and version, with the reason
   «پیش از راه‌اندازی دریافت پرداخت در فروش مصرف شده بود». Ids come from `gen_random_uuid()`. The account's
   `version` isn't changed. The old table is left in place, no longer written or read, and is dropped by a later cleanup;
   so a rollback of the code finds the old data intact. Being additive and reversible, this isn't a hard-to-undo data
   change. The migration's SQL is checked against a copy of production's data on staging before release.
6. **Area 4's set-aside UI and commands go.** `SetAsideReceipt` and `BringBackReceipt` commands, their routes and
   the customer account's «خارج کردن از فرآیند فروش» / «بازگرداندن» buttons and dialogs are removed, with their
   problem types (`receipt-set-aside`, `receipt-not-set-aside`) where nothing else maps them. The cheque list's
   «خارج از فرآیند فروش» badge and separate total go: such a cheque isn't in the list.
7. **Navigation.** A finance page `finance/receipt-triage` «دریافت پرداخت» for `[system_admin, treasurer]`, switched
   by the `'finance'` feature, with its own icon line in `navigation-icon.ts`; the treasurer's home shortcut is
   that page. The System Admin's shortcuts don't change.
8. **Acceptance tests.** The treasurer persona is «محمد» (`username: mohammad`, role «خزانه‌دار») in
   `acceptance-tests/screenplay/common/personas.ts`. «دریافت‌های زیر در نوسا ثبت شده باشند» keeps its wording in
   every other finance feature and, after seeding Nosa, now also allocates each seeded receipt to sales as the
   System Admin, as the new feature's description states: those features describe sales' work on receipts already
   allocated to it. The new «… و هنوز تعیین تکلیف نشده باشند» seeds only. Without this, 9 feature files' backgrounds
   would change for no business reason. Every older «تلاش کاربر بدون دسترسی …» outline that lists finance's personas
   is not extended here; only the agreed blocks change.

## Decided by the technical person

None.

## What's left to the builder

- Wording of the page's empty states, the set-aside dialog's title and button («کنار گذاشتن دریافت», «ثبت»), and
  where the history opens (a row button «سابقه» opening a dialog is suggested), within the frontend's markup rules.
- The exact icon for the new page.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/receipt-triage.feature | feature | "دریافت پرداخت: تعیین تکلیف دریافت‌های مشتریان توسط خزانه‌دار" | new | - | - |
| acceptance-tests/specs/finance/receipts-and-credit.feature | rule | - | removed | - | "دریافتی که ربطی به فروش ندارد با ذکر دلیل از فرآیند فروش خارج می شود و با ذکر دلیل برمی گردد" |
| acceptance-tests/specs/finance/receipts-and-credit.feature | scenario | "سایر نقش‌ها، خزانه‌دار هم، حساب‌های مشتریان را نمی بینند" | changed | "مدیرعامل، حسابدار فروش و مدیر فروش هر سه حساب‌های مشتریان را می بینند و تسویه می کنند و نقش‌های دیگر هیچ‌کدام را" | "سایر نقش‌ها حساب‌های مشتریان را نمی بینند" in rule "مدیرعامل، حسابدار فروش و مدیر فروش هر سه حساب‌های مشتریان را می بینند و تسویه می کنند و نقش‌های دیگر هیچ‌کدام را" |
| acceptance-tests/specs/finance/cheque-list.feature | rule | "چکی که خزانه‌دار کنار گذاشته یا هنوز به فروش تخصیص نداده در فهرست نمی آید" | changed | - | "چکی که از فرآیند فروش خارج شده با همین نشان در فهرست می آید و جدا جمع می شود" |
| acceptance-tests/specs/finance/sales-cash-plan.feature | scenario | "دریافتی که خزانه‌دار کنار گذاشته در تراز نمی آید" | changed | "هر دریافت یک بار و با تمام مبلغش حساب می شود و تخصیص یا انتقال به اعتبار فقط از آنچه از تعهد مانده کم می کند" | "دریافتی که از فرآیند فروش خارج شده در تراز نمی آید" in rule "هر دریافت یک بار و با تمام مبلغش حساب می شود و تخصیص یا انتقال به اعتبار فقط از آنچه از تعهد مانده کم می کند" |
| acceptance-tests/specs/home/role-based-home-page.feature | scenario | "میانبرهای خزانه‌دار" | new | "هر نقش دقیقاً میانبرهای تأیید شده خود را، گروه بندی شده بر اساس دسته بندی اصلی نرم افزار، در صفحه اصلی می بیند" | - |

The files: [receipt-triage.feature](../../../acceptance-tests/specs/finance/receipt-triage.feature),
[receipts-and-credit.feature](../../../acceptance-tests/specs/finance/receipts-and-credit.feature),
[cheque-list.feature](../../../acceptance-tests/specs/finance/cheque-list.feature),
[sales-cash-plan.feature](../../../acceptance-tests/specs/finance/sales-cash-plan.feature),
[role-based-home-page.feature](../../../acceptance-tests/specs/home/role-based-home-page.feature).
