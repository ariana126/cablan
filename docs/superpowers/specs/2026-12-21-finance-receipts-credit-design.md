# Finance area 4: receipts, allocation and customer credit — design

- **Date:** 2026-12-21
- **Status:** Approved 2026-12-21
- **Roadmap:** `2026-12-08-finance-sales-receivables-big-picture-design.md`, §6 row 4. Where the two
  disagree, this document wins for area 4 (it narrows row 4: see R2, R9).
- **Source:** BRD v2.0 (`.tmp/BRD_Cablan_Sales_Business_V2.md`) §7.1, §7.2 (first paragraph), §7.3,
  §8, §9.2.
- **Builds on:** area 2 (`2026-12-21-finance-settlement-terms-design.md`, obligations) and area 3
  (`2026-12-21-finance-invoice-conversion-design.md`, firm obligations from invoices). **Neither is
  built yet**; area 4 is built after area 3, on the code they leave. Where this design changes one of
  their rules (§5.7), the change is made when area 4 is built.

## 1. Intent

Areas 2 and 3 say what each customer owes and when. Area 4 records **what was paid against it**. Nosa
already knows that money came in and from whom: it is on the customer's detail ledger. What Nosa does
not know is which obligation each payment was for (BRD §7.1). Area 4 lets a person **allocate** each
receipt to the customer's obligations. A surplus goes to the customer's **credit** in Cablan, and that
credit can be spent on obligations later. Receipts that have nothing to do with sales can be
**set aside**. Through all of it, the same Rial is never counted twice (BRD §7.3).

This is the first area that reads money coming in. The تراز (area 6) will use it to show what was
received and what is still owed.

## 2. What Nosa holds (mapped 2026-12-21, dev stack, read-only)

- **The customer's ledger.** Receipts are **credit lines** on account `1/103/01/01`
  «حسابهای دریافتنی تجاری» (`_Accs.acc_Code`). The customer is `_Transes.tr_Det1Key` (the `_Dets` key
  that pro-formas also use, `pr_CustKey`), the date is `_Arts.art_Date` (`art_Key = tr_ArtKey`) and the
  amount is `tr_Cre`. Debit lines on the same account are invoices («بابت فاکتور فروش…») and bounced
  cheques returned («استرداد چک دریافتنی برگشتی…», area 5). Area 4 reads credit lines only. From
  2026-10-01 there are 560 credit lines across 53 customers. **None of the eight in-scope pro-forma
  customers has a ledger line since the start date yet.**
- **Nosa doesn't record what kind of receipt a line is.** Only the free-text description (`tr_Desc`)
  hints at it. Of the 560:
  - 67 «دریافت چک از … به تعداد N عدد»: cheques;
  - 302 «واریز به ملی 6007» and similar: bank deposits;
  - 70 «پرداخت به آقای …»: the customer paid a third party for Cablan;
  - the rest: «تعدیل حساب …» (a balance moved between detail accounts, including netting against a
    copper or tin purchase), «وصول چک …», gold or currency bought from the customer, an LC, «بستن
    حساب», and some with no description at all.

  Vouchers (`_Arts`) are daily batches that mix unrelated customers and accounts, so the matching
  counter-line of a deposit can't be found reliably.
- **Cheques are structured.** Each received cheque is a `_CFCDocs` row with `cfcd_Type = 0`,
  `cfcd_DetKey` = the customer, `cfcd_Num` the cheque number, `cfcd_Date` its **due date** and
  `cfcd_Amount`. It enters on a debit line of `1/103/02/02` «اسناد دریافتنی تجاری نزد صندوق»
  (`tr_CFCDocKey`, `tr_CFCDocRel = 2`) in the **same voucher** as the customer's credit line.
  - For each (voucher, customer), the customer's cheque credit lines add up exactly to that customer's
    cheques in the voucher in every case checked but one. That includes vouchers with two lines
    sharing the cheques (for example voucher 10978: 105,000,000 + 20,000,000 = four cheques totalling
    125,000,000).
  - The one exception, voucher 11130, has lines of 171,166,400 against cheques of 177,466,400.
  - Line by line, 42 of 67 match exactly.
  - Due dates can be months before the receipt (cheques due 2026-07 received on 2026-10-14) or after
    it.
- **Goods settlement** (copper, tin) is **not** a priced warehouse receipt on the customer's own ledger,
  which is what BRD §7.1 assumed. The metal is bought from the customer through a separate supplier
  detail account (for example «پور جعفری - مس», on payables `2101/01/01`, with an inventory document).
  It is then cleared against the receivable with «تعدیل حساب …» lines.
- **Deposits with no known customer.** No account plainly holds them. The closest is
  `2201/01/011` «برداشت نامشخص»: 7 lines since the start date, none with a customer.
- **Fractions of a Rial** occur in Nosa amounts (`money`, four decimals), for example 25,480,308.9.
  Area 0 already rounds the pro-forma amount to a whole Rial (`CAST(... AS decimal(38,0))`).

## 3. Goals, non-goals, anti-goals

**Goals**
- For each customer, list the receipts since the start date, read live from Nosa: one row per ledger
  credit line, with a cheque line broken into its individual cheques.
- A person allocates receipts to the customer's firm obligations: several receipts to one obligation,
  or one receipt across several. They can also move a receipt's surplus to the customer's credit,
  spend credit on firm obligations, and undo any of these with a reason.
- A person can set aside a receipt that isn't a sale, and bring it back, each time with a reason.
- Each customer has an opening credit, zero unless the System Admin enters one (BRD §9.2).
- Every obligation shows what is settled and what is still owed. Every receipt shows what is
  allocated, what was moved to credit and what is left unallocated. Unallocated receipts and
  mismatches are flagged.

**Non-goals**
- **Goods settlement and deposits with no known customer** move to a new area, **4b** (R9). They wait
  until the sales accountant explains how each is really recorded in Nosa (§2).
- Telling receipt kinds apart from the description text (R2).
- Bounced cheques, replacement payments and how a cheque sits in the plan (area 5). Area 4 only knows a
  cheque's due date.
- The تراز (area 6), the follow-up inbox (area 8), and pre-start obligations (area 9; opening credit
  is the one go-live value area 4 brings).
- Allocating to **forecast** obligations (R5).
- Customer scoring, lateness, and Nosa's own ledger balance (BRD §7.1, §7.3: Cablan's credit is not
  Nosa's balance).

**Anti-goals**
- **A receipt counted twice.** At every moment, for every receipt:
  allocated + moved to credit ≤ its amount. For every customer: credit spent + credit moved back ≤
  opening credit + credit moved in. Nothing in this area creates money.
- **An obligation settled beyond its amount.**
- **A settled obligation silently leaving the totals:** an obligation with any settlement never goes
  out (§5.7).
- **Storing Nosa's amounts, dates, numbers or descriptions** (D4). Cablan stores only its own records:
  receipt references with the allocations, transfers, set-asides and the amounts it moved.
- **Allocating or setting aside by a read, a job or a sync** (D5, ADR 0005).

## 4. Decisions

| # | Decision |
|---|---|
| R1 | **A receipt** is a credit line on the customer's `1/103/01/01` ledger, dated on or after the start date. Exception: a cheque line is replaced by its cheques (§5.1). The amount is rounded to a whole Rial the way area 0 rounds. |
| R2 | **Kinds** (user, 2026-12-21): Cablan recognises **cheques** by itself from Nosa's cheque records. Every other line is **cash/transfer** («نقد/واریز»). Nothing is guessed from the description. A line that isn't sales money is set aside by a person (R6). |
| R3 | **Allocation** is a person's act: an amount from one receipt to one **active firm** obligation of the **same customer**. It is never more than the receipt has left or more than the obligation still owes. |
| R4 | **Customer credit** («اعتبار حساب مشتری») is held per customer detail code. Credit comes in from opening credit or from a receipt's surplus moved in. It goes out when spent on an active firm obligation of that customer. The balance is never negative. Moving credit never creates money (BRD §7.3). |
| R5 | **Firm obligations only** (my call). A forecast can still shrink, move or be taken out by areas 2–3. Settling one would tie money to an amount that is not yet owed. Money paid ahead of an invoice waits as unallocated or as credit, and is allocated once area 3 makes the obligation firm. Sina confirms. |
| R6 | **Setting aside** («خارج از فرآیند فروش», BRD §7.1): a person takes a receipt with nothing allocated or moved from it out of the process, with a reason. It can be brought back, with a reason. |
| R7 | **Undoing** an allocation, a credit spend or a move to credit is always possible, needs a reason (BRD §8: removing an allocation), and keeps the history. Moving credit back to its receipt is limited to the customer's current balance. |
| R8 | **Roles** (as areas 1–3): the System Admin, the sales manager and the sales accountant may allocate, move and spend credit, set aside, and undo. **Opening credit is the System Admin's** (my call: BRD §9.2 has the development team enter it at go-live, and it is the one value that creates credit not traceable to a receipt). Sina confirms. |
| R9 | **Area 4b, new**: goods settlement (copper, valued at the customer's invoice, kept apart from cash) and deposits with no known customer (shown apart, the original deposit date kept). Both wait until the sales accountant explains how they are recorded in Nosa. Until 4b lands, a «تعدیل حساب» line for copper reads as cash/transfer unless someone sets it aside. |
| R11 | **Methods are shown, not enforced** (user, 2026-12-21): an allocation or a credit spend may settle a term whatever methods the term agreed (area 2, T2). The allocate and spend dialogs show each obligation's agreed methods beside it; nothing is refused or asks for a reason on that account. |
| R10 | **No System Admin exception** (the rule for every new feature; none was asked for). |

## 5. The rules in detail

### 5.1 Reading receipts

- **Customer.** The ledger line's detail account (`tr_Det1Key`), identified to the rest of finance by
  its detail code, as area 0 identifies a pro-forma's customer. A credit line with no detail account
  isn't a customer receipt. It is not read in area 4 (area 4b).
- **Cheque lines.** Group, per voucher and customer:
  - **the customer's cheque lines:** credit lines whose voucher holds at least one received cheque of
    that customer;
  - **the customer's cheques in that voucher:** `cfcd_Type = 0`, `cfcd_DetKey` = the customer, on a
    debit line of the voucher.

  If the two totals are equal, the cheques are the receipts, one per cheque, and the lines are not
  shown. If they differ, the lines stay as receipts of kind cheque, marked with a «مغایرت چک» flag
  (§5.6). A person can still allocate them. The data doesn't say which cheque a line holds, so Cablan
  doesn't guess.
- **What a receipt shows:**
  - kind;
  - date (the voucher date; for a cheque, the date it was received);
  - for a cheque, its number, bank and due date;
  - amount and the Nosa description;
  - the voucher number (`art_Num`), so the office can find it.
- **Reference** (opaque to everyone but the adapter): one for a ledger line and one for a cheque,
  never confused with each other. A cheque's reference is its own, so it survives the line being
  re-entered. It is what Cablan's records hold.
- **Date bound.** The start date (D11) applies to the receipt's date, which is the voucher's, never to
  a cheque's due date.

### 5.2 Amounts per receipt and per obligation

For a receipt:
- **allocated** = the sum of its active allocations;
- **to credit** = the sum of its active moves to credit;
- **unallocated** = amount − allocated − to credit. Never negative, by R3, R4 and R7 together.
- A set-aside receipt has nothing allocated, nothing moved to credit, and its unallocated amount
  doesn't count as unallocated money.

For a firm obligation:
- **settled** = the sum of active allocations to it + the sum of active credit spends on it;
- **still owed** = amount − settled.

An obligation's amount never changes, because areas 2–3 take an obligation out and create a new one.
So "still owed" can only rise when a settlement is undone.

For a customer:
- **credit balance** = opening credit + active moves in − active spends.

### 5.3 Actions

| Action | Input | Refused (Persian, 400 unless marked) when |
|---|---|---|
| Allocate | receipt, one or more (obligation, amount) rows, version | receipt set aside or not this customer's; obligation not active, not firm, or not this customer's; an amount ≤ 0; total > unallocated; an amount > the obligation's still owed |
| Move to credit | receipt, amount, version | set aside; amount ≤ 0 or > unallocated |
| Spend credit | one or more (obligation, amount) rows, version | obligation as in Allocate; total > credit balance |
| Undo an allocation / a spend | which, reason, version | already undone; no reason |
| Move credit back to its receipt | which move, reason, version | already undone; no reason; amount > credit balance now («این اعتبار خرج شده است؛ ابتدا مصرف آن را برگردانید.») |
| Set aside / bring back | receipt, reason, version | something allocated or moved from it; no reason |
| Set opening credit (System Admin) | amount ≥ 0, reason, version | lowering it would make the balance negative; no reason |
| Any | stale version | 409 «تغییر توسط کاربر دیگر» (as before) |

Reasons are trimmed, 1–500 characters, as in area 1. Allocating, moving to credit and spending need no
reason (BRD §8 lists only removing an allocation). Every undo, set-aside, bring-back and opening credit
needs one.

### 5.4 The customer's account page («حساب مشتری»)

A new page per customer, reached from a new list «حساب‌های مشتریان». The list shows each customer with a
pro-forma or a receipt since the start date, with:
- unallocated total;
- credit balance;
- firm obligations still owed;
- flags.

```
  حساب مشتری · مهندس پور جعفری (02/5/620)
  اعتبار حساب: 12,000,000 ریال  (اولیه: 0)            [ثبت اعتبار اولیه — مدیرعامل]
  دریافت تخصیص‌نیافته: 47,500,000 ریال    تعهد قطعی باقی‌مانده: 120,000,000 ریال

  دریافت‌ها
  تاریخ       نوع         شرح / چک                       مبلغ         تخصیص‌یافته   به اعتبار   مانده
  1405/09/24  نقد/واریز   واریز به ملی 6007  (سند 520)   30,000,000   30,000,000   —          0
  1405/09/14  چک          چک 594227 · سررسید 1405/07/26   31,093,750   19,093,750   12,000,000  0
  1405/09/13  نقد/واریز   تعدیل حساب مس (سند 513)         4,305,000    —            —          — خارج از فرآیند فروش
  1405/09/10  نقد/واریز   واریز به ملی 9000 (سند 514)    47,500,000   —            —          47,500,000  [تخصیص] [به اعتبار] [خارج کردن]

  تعهدات قطعی
  پیش‌فاکتور    نوع          مبلغ          سررسید      تسویه‌شده     باقی‌مانده
  1405090801  قسط ۱ (10347) 70,000,000   1405/10/08  49,093,750   20,906,250   [تسویه از اعتبار]
  ...

  تاریخچه (newest first: who, when, what, reason)
```

- The «تخصیص» dialog lists the customer's active firm obligations that still owe something, by due
  date then pro-forma, each with its agreed methods (R11). The user enters amounts. The running total
  is shown against the receipt's unallocated amount.
- Opening the obligations from a pro-forma: area 2's obligations table gains «تسویه‌شده» and
  «باقی‌مانده», and each firm obligation lists the receipts and credit that settle it. Allocating
  happens on the customer page, not on the pro-forma page (my call: allocation starts from the money).
- A pro-forma's customer with no detail code (area 1's flag) has no account page. Its obligations
  can't be settled until Nosa gives it one.
- Persian copy, RTL, Jalali dates, amounts in Rial, per root `CLAUDE.md` and `cablan-design-system`.

### 5.5 History and audit

- Every action is an event carrying the reason (where there is one). Each lands in the audit log
  (ADR 0007, `recordType: 'CustomerAccount'`), hidden from the Factory Manager as finance is.
- Audit entries snapshot the receipt's description, cheque number, amounts and the pro-forma number
  as they stood (area 1's precedent: an audit row is history held by `audit-logging`).
- The page's history lists the same actions.

### 5.6 Flags (computed at read time)

| Flag | When | Where |
|---|---|---|
| Unallocated receipt («دریافت تخصیص‌نیافته») | a receipt not set aside with unallocated > 0 | customer list and page |
| Cheque mismatch («مغایرت چک») | a voucher's cheque lines and cheques of the customer differ (§5.1) | the lines; customer list |
| Receipt mismatch («مغایرت دریافت») | a receipt with active allocations or moves that Nosa no longer holds (also when it is now dated before the start date, or now belongs to another customer), or whose amount is now below its allocated + to credit | the receipt; customer list |
| Customer mismatch («مغایرت مشتری») | a pro-forma whose obligations carry active settlements from an account other than its customer's in Nosa now | pro-forma list and page; both customers' pages |

The fix for a mismatch is a person's: undo what no longer fits. A receipt Nosa no longer holds stays
listed through its Cablan records, labelled «در نوسا یافت نشد». Without its live description, it
shows by reference.

**Money that comes back under a new reference** (my call, after the builder check). A ledger line
re-entered in Nosa, a receipt moved to another customer, or a voucher switching between split cheques
and a mismatched line all show the same money under a new reference while the old one is flagged
«مغایرت دریافت». Cablan does not try to pair the two: no change detection (D5). The flag is how the
user finds them, and the تراز (area 6) leaves a flagged receipt's records out until a person decides,
as BRD §3.4 asks for documents in dispute.

**A pro-forma's customer changed in Nosa after settlement** (my call, after the builder check): each
settlement records the account it came from. A settlement on a pro-forma is refused while any of its
obligations has an active settlement from another account («این پیش‌فاکتور تسویه‌هایی از حساب مشتری
دیگری دارد؛ ابتدا آن‌ها را برگردانید.»), so an obligation is never settled from two accounts.

### 5.7 Interaction with areas 1–3 (changes to their rules)

The rule: **an obligation with an active settlement never goes out.** Each move below is refused
while it would take one out, with «این تعهد تسویه شده است؛ ابتدا تخصیص‌های آن را برگردانید.» naming
the obligations:

| Happens (area) | Takes out | With a settled obligation |
|---|---|---|
| Step back, void (1) | every active obligation | refused |
| Close (1) | forecasts only | allowed: firm obligations stay |
| Terms changed while approved (2) | every active obligation | refused |
| Delivery date changed (2) | forecasts depending on it | allowed: forecasts are never settled (R5) |
| Undo a conversion (3) | its firm obligations | refused (closes area 3's open point) |

BRD §4.1 says a void sends prior receipts to customer credit. That belongs to area 7, where it will be
a recorded decision. Here, a person undoes the allocations first, then moves the money to credit if
they want.

### 5.8 Concurrency

Every write carries the version of the customer's account record the user saw. If it changed, the
answer is 409 and the page re-reads it.

The rule in §5.7 crosses two records: the pro-forma's agreement (areas 1–3) and the customer's
account. So both a settling write and a write that takes obligations out first take a **lock on the
customer** for the length of their transaction, then check the other side. One of two racing writes
always sees the other's result. The pro-forma's customer is the one Nosa gives at that moment. How the
lock is taken is the builder's call (for example a Postgres advisory lock keyed by the detail code).

## 6. Approaches considered (where allocations live)

- **A. One customer-account aggregate per detail code (chosen, my call).** It holds the set-asides,
  allocations, credit moves, credit spends and opening credit of one customer. Its two real
  invariants — no receipt over-used, the balance never negative — live inside it. "No obligation
  settled beyond its amount" holds there too: every settlement of an obligation comes from its
  customer's account, and an obligation's amount never changes. The one rule that crosses records
  (§5.7) is kept by the per-customer lock.
  - Cost: two aggregates must agree on one rule.
- **B. Allocations inside each pro-forma's agreement**, as area 3 put conversions there. One receipt
  spread over two pro-formas would split "no receipt over-used" across aggregates. Credit has no
  pro-forma at all.
  - Rejected.
- **C. One aggregate per customer holding the customer's agreements and account together.** Every rule
  sits in one place, but areas 1–3 would have to be re-keyed from the pro-forma to the customer. A
  customer's every write would also contend with every other.
  - Rejected.

## 7. Shape (constraints; names are the builder's)

- **Sales-data port.** New reads in finance's language, never one query per customer (ADR 0012):
  - "the receipts of all customers since the start date" (the list's totals and flags);
  - "the receipts of one customer" (the page).

  Each gives the reference, customer detail code and name, kind, date, amount, description and voucher
  number, plus the cheque's number, bank and due date, and the cheque-mismatch marker of §5.1. The Nosa
  adapter does the grouping of §5.1 in SQL or in the adapter; the account code `1/103/01/01` and
  `cfcd_Type = 0` stay inside it. It is verified by hand on staging. The in-memory source and the
  testing seeding endpoint gain receipts and cheques per customer, including a mismatched voucher.
- **Customers.** The list needs each customer seen in pro-formas or receipts since the start date. That
  is a read over both ports, no new Nosa table.
- **Domain.** The customer-account aggregate (§6) and the amounts of §5.2 as pure functions,
  unit-tested: over-allocation, the balance never negative, moving back limited by the balance, and
  set-aside only when unused. The agreement aggregate (areas 1–3) gains the §5.7 refusals. It asks
  through a port how much of each obligation is settled.
- **Commands** as in §5.3. Queries: the customer list, the customer page, and the pro-forma read
  gaining settled and still-owed amounts per obligation.
- **Persistence.** Finance's own tables (a Prisma migration). Nothing from Nosa is stored but receipt
  references.
- **Money** in exact integers (`bigint`), Rial. **"Today"** comes from the framework clock.
- **Frontend `features/finance`:** the list and page of §5.4, the allocate, move, spend, undo,
  set-aside and opening-credit dialogs, the settled columns on the pro-forma's obligations, and the
  flag chips. Refusals show inside the open dialog. The «مالی» menu gains «حساب‌های مشتریان».
- **Tests:** in-memory sales data only (D9).

## 8. Gherkin

The plan's first task writes `acceptance-tests/specs/finance/receipts-and-credit.feature` (Persian),
with a checkpoint for the user and Sina before anything is built. It covers:
- the receipts list (a deposit, a cheque line split into cheques, a mismatched voucher);
- allocating one receipt across two obligations, and two receipts to one;
- the refusals of §5.3;
- surplus to credit and spending it;
- undoing each action, including moving credit back after it was spent;
- setting aside and bringing back;
- opening credit (System Admin only);
- the settled columns on the pro-forma;
- the §5.7 refusals;
- the four flags;
- the roles.

Sina is asked to confirm in particular: R5 (firm only), R8 (opening credit by the System Admin), the
cheque split of §5.1, and §5.7 (void refused while settled; undo first).

## 9. Roadmap changes (to the big picture when this is approved)

- Row 4 narrows to cheque and cash/transfer receipts, allocation to firm obligations, credit,
  set-asides and opening credit.
- A new row, **4b: goods settlement and deposits with no known customer** (R9). It depends on 4 and on
  the sales accountant's account of how each is recorded in Nosa.
- Area 6's first cut then lacks goods settlement, and owner-unknown money shows nowhere until 4b.

## 10. Open, outside this design

- Whether the sales accountant records anything in Nosa that marks a goods settlement or an unknown
  deposit (for 4b).
- Whether «پرداخت به آقای …» lines (the customer paying a third party for Cablan) count as sales money
  for the تراز. Area 4 treats them as cash/transfer. Area 6 or Sina may decide otherwise.
- Voucher 11130's cheque mismatch: a check on staging that §5.1's rule flags it and that the office
  agrees it is a real mismatch.

## 11. Left to the builder

Names of the records, tables, endpoints, events and components; how the lock of §5.8 is taken; the
receipt reference format; whether the cheque grouping runs in SQL or in the adapter; where the
settlement details sit on the pro-forma page; the dialogs' markup within the design system; the order
of the refusal checks (pinned in the plan's contract).

## Scenarios

The agreed scenarios are in
[receipts-and-credit.feature](../../../acceptance-tests/specs/finance/receipts-and-credit.feature),
tagged `@planned @task-finance-receipts-credit`. They replace design §8's plan to write the Gherkin in
the plan's Task 1: the user agreed the feature on the adoption card, and the technical person
confirmed that Sina's four points (R5, R8, the cheque split of §5.1 and §5.7) were already confirmed.
The building tasks are at the end of the [plan](../plans/2026-12-21-finance-receipts-credit.md).

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/receipts-and-credit.feature | feature | "دریافت‌های مشتری، تخصیص به تعهدات و اعتبار حساب مشتری" | new | - | - |

Settled while agreeing the scenarios (my calls, not in the sections above):

- **A pro-forma with an active settlement offers only «مختومه کردن»** among its moves, as area 3
  does for a pro-forma with a converted invoice. That way a button never shows only to be refused.
- **Refusal wording on the scenario side** (each a problem type pinned with its Persian text in the
  plan's contract): «مبلغ بیش از مانده دریافت», «مبلغ بیش از باقی‌مانده تعهد», «مبلغ تخصیص صفر»,
  «تعهد قطعی نیست», «تعهد مشتری دیگر», «مبلغ بیش از اعتبار حساب», «اعتبار خرج شده است», «دریافت
  دارای تخصیص», «دریافت خارج از فرآیند فروش», «اعتبار حساب منفی می شود», «تعهد تسویه شده است» (§5.7)
  and «تسویه از حساب مشتری دیگر» (§5.6). The missing reason and the stale version reuse «لزوم ذکر
  دلیل» and «تغییر توسط کاربر دیگر».
- **A receipt is named in the scenarios** by its voucher number («دریافت سند "520"») or, for a
  split cheque, by its cheque number («چک "594227"»). An obligation is named «پیش‌پرداخت», «قسط N
  فاکتور M» (firm, from a conversion) or «پیش‌بینی قسط N» (forecast).
- **The customer page's history** reads «تخصیص دریافت سند 520 به پیش‌پرداخت پیش‌فاکتور
  1405090801: 13,000,000» and «برگشت تخصیص …», with the reason.

## Handed over to the director

- Must be finished first: #174
