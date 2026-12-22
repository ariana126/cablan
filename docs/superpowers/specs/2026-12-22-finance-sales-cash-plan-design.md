# Finance area 6: sales cash plan (تراز فروش) — design

- **Date:** 2026-12-22
- **Status:** Approach and behaviour approved in the brainstorm, 2026-12-22. Points marked *(my call)*
  were added while writing and are listed in §10 for review.
- **Roadmap:** `2026-12-08-finance-sales-receivables-big-picture-design.md`, §6 row 6. Where the two
  disagree, this document wins for area 6.
- **Source:** BRD v2.0 (`.tmp/BRD_Cablan_Sales_Business_V2.md`) §3.4, §7.2, §7.3, §8.
- **Builds on:** areas 1–4, which are built, and **area 5** (`2026-12-22-finance-cheques-design.md`),
  which is designed but not built. Area 6 is built after it.
- **Plan:** `../plans/2026-12-22-finance-sales-cash-plan.md`

## 1. Intent

Management plans the company's money by day and by month. Area 6 is the report the earlier areas were
built for: for each Jalali day or month, for all customers or one, how much was received, which cheques
fall due, how much is owed for certain and how much is only forecast. No money is counted twice, and
nothing left out is hidden.

It is read-only. It records nothing and decides nothing. Every follow-up happens on the pro-forma and
customer pages that exist already.

## 2. What the data looks like (checked 2026-12-22, read-only)

- **Almost no invoice has a pro-forma yet.** Of 89 sales invoices dated from 2026-10-01, 88 have no line
  linked to a series-20 pro-forma. Together they are worth 1,770,379,815,710 Rial. Finance has no
  obligations for them until area 3b, so «تعهد قطعی» is far too low until then. The page has to say so.
- **An invoice's customer** is `_SalesArts.sart_CustKey` → `_InvCenters` → `_Dets`, the same path as a
  pro-forma's. All 88 have a detail code. The read takes about 1.5 seconds.
- **Most cheques are passed on**: 452 of the 612 received (area 5 §2).

## 3. Goals, non-goals, anti-goals

**Goals**
- One page, «تراز فروش», by Jalali month or day, for all customers or one, as far ahead as there is data.
- Received money, cheques, firm and forecast amounts are always separate.
- Everything left out for a decision is listed, with its amount and a link to where it is decided.
- Every figure opens into the records that make it up.
- The page says what it can't see yet.

**Non-goals**
- A running balance, or one total across the four columns (BRD §8: each period on its own).
- Invoices without a pro-forma as obligations (3b); goods settlement and unknown deposits (4b).
- Acting on anything from this page; the follow-up inbox and the customer statement (area 8).
- Excel export, print, charts, and the plan as it looked on a past date (D6).
- Storing or caching anything read from Nosa (D4).

**Anti-goals**
- An amount in two places at once: two columns, two periods, or a column and the decision list.
- A cheque shown as cash, or on any date but its own due date.
- Money from a bounced cheque in any column.
- An amount left out without being listed, except where §4.4 says there is nothing to decide.

## 4. The rules

"Today" is today in Tehran. Everything is computed when read.

### 4.1 The columns

| Column | What counts | Date |
|---|---|---|
| **وصول‌شده** | cash and transfer receipts, whole amount | the receipt's date |
| **چک‌های دریافتی** | split cheques with no bounce in force, whole amount | the cheque's due date |
| **تعهد قطعی** | what active firm obligations still owe | due date, today or later |
| **تعهد پیش‌بینی** | what active forecast obligations still owe | due date, today or later |

- **A receipt counts once, whole**, whatever was allocated, moved to credit or spent. Credit is never a
  source, and neither is opening credit.
- **«تخصیص‌نیافته»**, a fifth column, is the part of the first two that is neither allocated nor moved
  to credit. It is a detail of them, not an addition.
- **A cheque passed on to someone else still counts** on its due date: the customer's money paid for
  something, and passing it on is a use, which belongs to the full تراز later. Its state is shown in the
  details.
- **A cheque already due counts** on its due date even if it isn't cashed yet. Its state says so.
- A cheque received after finance's start date counts even when its due date is before it.
- A receipt set aside from sales («خارج از فرآیند فروش») counts nowhere.

### 4.2 The unavoidable overlap, shown

When a customer has paid and nobody has allocated it, or the money waits as credit, the plan holds both
the receipt and the obligation it will pay. Cablan doesn't guess which obligation that is (R3). The page
shows the two totals with this sentence:

> «این مبلغ پیش‌تر دریافت شده ولی هنوز تعهدی را تسویه نکرده است. تا وقتی تخصیص نیابد، تعهد مربوط به آن
> هم در تراز می‌ماند.»

The totals cover all dates, not only the chosen range.

### 4.3 Periods

- **Monthly** (the default): every Jalali month from the current one to the last one holding an amount.
  A range picked inside a month is widened to whole months.
- **Daily**: every day of the current Jalali month by default, or of the range picked.
- Each period in the range has a row, empty or not. A last row, «جمع», totals each column.
- A range is at most 120 months or 366 days. A default monthly range stops at 120 months *(my call)*: a
  cheque typed with the wrong year in Nosa must not break the page. If data lies beyond the range shown,
  the page says up to when it goes.

### 4.4 Left out, and listed under «نیازمند تعیین تکلیف»

| Item | Amount | Links to |
|---|---|---|
| **تعهد قطعی سررسیدگذشته**: firm, due before today | still owed | the pro-forma |
| **پیش‌بینی سررسیدگذشته**: forecast, due before today | still owed | the pro-forma |
| **چک برگشتی** / **چک برگشتی در انتظار وصول**: area 5's flag | the cheque | the customer's account |
| **مغایرت چک**: a line that doesn't match its voucher's cheques (its due date is unknown) | the line | the customer's account |
| **مغایرت دریافت**: used, but gone from Nosa, moved, or now smaller than what was used | the receipt, or what was used when Nosa no longer holds it | the customer's account |
| **مغایرت پیش‌فاکتور**: obligations, invoice or customer mismatch (areas 2–4) | everything it still owes | the pro-forma |
| **پیش‌فاکتور یافت نشد**: Nosa no longer holds it from the start date on | everything it still owes | none |
| **شرایط تسویه ناقص**: approved, terms incomplete | what its obligations still owe; its final amount when it has none | the pro-forma |

- **Each amount is in one place.** For a pro-forma, the first that applies wins: not found, mismatch,
  incomplete terms, then overdue for each obligation. For a receipt: set aside (nowhere), receipt
  mismatch, cheque mismatch, bounced, then a column.
- An item that owes nothing is not listed.
- **A bounced cheque that paid nothing isn't listed**: area 5 §5.3 says there is nothing to decide. It
  is still in no column.
- Being listed changes nothing about the debt (BRD §8).
- The list ignores the date range and follows the customer filter. Each kind shows its count and total.

### 4.5 What the plan can't see

- **Invoices without a pro-forma.** From the start date on: the count, and the total of their lines with
  no series-20 pro-forma. A partly linked invoice counts for the unlinked part. The page says:
  «<n> فاکتور به مبلغ <x> ریال پیش‌فاکتور ندارد و در تعهد قطعی نیامده است.» Some of it may be paid
  already; the sentence says what is missing, not what is owed. It goes away when 3b covers them.
- **Copper and other goods settlements** still look like cash until 4b (area 4, R9). The page says:
  «تسویه با کالا (مانند مس) هنوز از وصول نقدی جدا نشده و واریزی‌های بدون مشتری در این گزارش نیست.»

### 4.6 One customer

- An obligation belongs to its pro-forma's customer in Nosa now, a receipt to its own customer, an
  invoice to its own.
- The choices are the customers with anything on the page, by name, searchable by name or detail code.
- A pro-forma with no detail code counts under «همه مشتریان» only.

## 5. The page

```
  تراز فروش
  [ماهانه | روزانه]   مشتری [همه مشتریان ▾]   از تاریخ [ ]  تا تاریخ [ ]   [پاک کردن بازه]

  ⚠ 88 فاکتور به مبلغ 1,770,379,815,710 ریال پیش‌فاکتور ندارد و در تعهد قطعی نیامده است.
  تخصیص‌نیافته: 47,500,000 ریال    اعتبار مصرف‌نشده: 12,000,000 ریال

  دوره         وصول‌شده     چک‌های دریافتی   تعهد قطعی     تعهد پیش‌بینی   تخصیص‌نیافته
  دی ۱۴۰۵     20,000,000   —               —            —             20,000,000
  بهمن ۱۴۰۵   —            8,000,000       14,000,000   21,000,000    8,000,000
  اسفند ۱۴۰۵  —            7,000,000       14,000,000   21,000,000    7,000,000
  جمع         20,000,000   15,000,000      28,000,000   42,000,000    35,000,000

  نیازمند تعیین تکلیف
  نوع                       مشتری          شرح                           سررسید       مبلغ
  تعهد قطعی سررسیدگذشته     الکتریک پارس   پیش‌پرداخت · 1405090801        1405/09/15   30,000,000
```

- A figure above zero in the first four columns is a button. It opens a dialog listing its records:
  date, customer, description, amount, the unallocated part, and a cheque's state, each linking to its
  pro-forma or customer account. The dialog's total equals the figure, because both come from the same
  read. The «تخصیص‌نیافته» and «جمع» figures are plain text.
- «تراز فروش» is the first page under «مالی».
- With Nosa unreachable, the page shows the usual «اطلاعات نوسا در دسترس نیست.» and nothing else.
- Persian, RTL, Jalali, Rial, per root `CLAUDE.md` and `cablan-design-system`.

## 6. Roles and records

- The three finance roles see it all: the System Admin, the sales manager and the sales accountant.
- Nothing is written, so there is no table, no audit entry, no dependency rule and no System Admin
  exception.

## 7. Approaches considered

**Where the plan is computed**
- **A. Live, by a pure function over one read of each source (chosen).** It matches D4, and the rules of
  §4 can be tested without a database. Each view costs a handful of Nosa queries, about what the customer
  list costs plus one.
- **B. Stored plan rows, refreshed as things change.** Faster, but Nosa changes without telling us, so it
  needs a sync, which D5 rules out.
- **C. One SQL query in Nosa.** The obligations, allocations and decisions aren't there.

**How a figure opens**
- **A. The answer carries its records with the rows (chosen).** No second Nosa read, and a figure can't
  disagree with its details.
- **B. A second request per figure.** Smaller answers, but Nosa may change between the two reads.

If staging shows the page is slow, the big picture's §7 allows a short cache in the adapter. It is not
part of this area.

## 8. Shape

- **Domain:** a pure `salesPlan` function turning the sources into dated entries and decision items, and
  a Jalali period value that splits a range.
- **Sales-data port:** one new method, the invoices without a pro-forma. Nosa stays in its adapter.
- **Application:** one query. **HTTP:** one `GET`. **Frontend:** one page and one dialog.
- **Tests:** in-memory data only (D9). The new Nosa query is checked by hand on staging.

## 9. Gherkin

The plan's Task 1 writes `acceptance-tests/specs/finance/sales-cash-plan.feature`, with a checkpoint for
the user and Sina. Sina is asked to confirm:
- a cheque passed on to someone else still counts on its due date (§4.1);
- a pro-forma with a mismatch leaves the plan whole, not only the part in dispute (§4.4);
- the overlap sentence of §4.2 is enough, with no automatic netting;
- until 4b, copper shows as cash unless someone sets it aside (§4.5).

## 10. Calls made while writing this (open to correction)

- The 120-month and 366-day limits (§4.3).
- Approved pro-formas with incomplete terms are listed, since their money is otherwise invisible (§4.4).
- Pro-formas Nosa no longer holds are listed too (§4.4).
- Set-aside receipts are neither counted nor listed: that decision has been made (§4.1).
- The monthly view opens first (§4.3).

## 11. Open, outside this design

- **3b is now the most valuable next area.** Without it the firm column holds almost nothing.
- **How 3b removes the coverage sentence**: its design decides which invoices still count as missing.
- Overdue items and mismatches will also feed area 8's inbox. It can reuse the decision items of §4.4.

## Scenarios

The stakeholder agreed the scenarios of this area on the adoption card. They stand, tagged
`@planned @task-finance-sales-cash-plan`, in
[sales-cash-plan.feature](../../../acceptance-tests/specs/finance/sales-cash-plan.feature), and
their pending steps in `acceptance-tests/step-definitions/finance/finance-sales-cash-plan.planned.steps.ts`.
They replace Task 1, Steps 1 and 3, of the [plan](../plans/2026-12-22-finance-sales-cash-plan.md): the
feature is written and agreed, so the checkpoint is passed. The four points of §9 that Sina was to
confirm are agreed scenarios: a passed-on cheque counts on its due date, a mismatched pro-forma is
listed whole and once, the overlap sentence stands without netting, and the goods-settlement
sentence stands.

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/sales-cash-plan.feature | feature | "تراز فروش" | new | - | - |

Wording the scenarios fix, which the pinned contract leaves open, checked while automating (Task 7):
- A month's period reads «آذر ۱۴۰۵» (Persian digits, as `periodLabel`), a day's «1405/11/02», and a
  zero «—».
- In the details dialog a cheque's description is «چک <number>», and a bounced-cheque decision's
  title is the same. If `receiptLabel` reads otherwise, the step maps it; the scenario wording stays.
- The invoices table of the scenarios gains «کد تفصیلی» and «مشتری» for the seed's new `customer`;
  «-» in «پیش‌فاکتور» and «مبلغ برای پیش‌فاکتور» means an invoice with no pro-forma line.

## Handed over to the director

- Must be finished first: #183
