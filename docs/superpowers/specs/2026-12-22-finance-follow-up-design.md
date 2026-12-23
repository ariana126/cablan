# Finance area 8: follow-up work, statement and cheque list — design

- **Date:** 2026-12-22
- **Status:** Approach and behaviour approved 2026-12-22. Calls added while writing are marked *(my call)*
  and listed in §10.
- **Roadmap:** `2026-12-08-finance-sales-receivables-big-picture-design.md`, §6 row 8. Where the two
  disagree, this document wins for area 8.
- **Source:** BRD v2.0 (`.tmp/BRD_Cablan_Sales_Business_V2.md`) §3.4, §8.
- **Builds on:** areas 1–4 (built), then 5 (#183), 6 (#184), 3b (#185), 7 (#186) and 7b (#187), which are
  designed and are built first.
- **Plan:** `../plans/2026-12-22-finance-follow-up.md`

## 1. Intent

Finance now flags everything that needs a person, but each flag sits on its own pro-forma, invoice or
customer. To find the day's work, someone has to open the lists one by one. Area 8 puts that work in one
place, so nothing that needs a decision is missed. It also answers two everyday questions: what does this
customer owe and when, and which cheques fall due.

All of it is read-only. Decisions stay on the pages that already take them.

## 2. Where things stand

- **The تراز lists what it leaves out** under «نیازمند تعیین تکلیف» (area 6 §4.4, extended by 3b and 7). That
  list explains amounts, so it skips anything that owes nothing. It also has no expiring pro-formas,
  invoices to convert or unallocated receipts, and only counts invoices without terms.
- **Some work owes nothing.** Take a pro-forma whose 100,000,000 is fully paid, then raised to 120,000,000 in
  Nosa. Its obligations owe 0, so the تراز doesn't list it, yet 20,000,000 has no obligation. It is
  «شرایط تسویه ناقص» when its terms are fixed amounts that no longer add up, «مغایرت پیش‌فاکتور» when they
  still cover the new amount (a percentage or «الباقی»), as area 2 flags it (§5.1).
- **There is a lot of it.** Since 2026-10-01 Nosa has 612 received cheques (area 5 §2) and 92 invoices
  without a pro-forma (area 3b §2). One flat list would be unusable.
- **The customer's account** lists firm obligations, receipts and credit. It has no forecasts and marks
  nothing as overdue.

## 3. Goals, non-goals, anti-goals

**Goals**
- One page, «پیگیری‌ها», with every open item that needs a person, grouped by kind.
- A customer's obligations by due date, firm and forecast, with totals, on the customer's account.
- One page, «چک‌های دریافتی», with every received cheque by due date.

**Non-goals**
- Acting on anything from these pages, or marking an item done, snoozed or assigned.
- A statement to give to the customer. This one is for the finance team (approved).
- Print and Excel export (BRD §2.4), notifications, and a count on the menu or the home page.
- Cheques the company issues, or cheques received before the start date (area 9).
- Goods settlement and deposits with no known customer (4b).
- Lines whose cheques don't match (§5.3): they have no due date.

**Anti-goals**
- An item that finance flags and this page doesn't show, except where §5.1 says why.
- The page and the تراز giving different answers about the same item.
- An item hidden by a person while its cause remains.
- Credit subtracted from what a customer owes. Cablan never guesses which obligation it will pay (area 4).

## 4. Decisions

| # | Decision |
|---|---|
| F1 | **The statement is internal**, a section of the customer's account (approved). |
| F2 | **An item leaves only when its cause is gone** (approved). |
| F3 | **Unallocated receipts take one row per customer** (approved). |
| F4 | **The تراز keeps its own list** (approved). Both pages use one calculation. |
| F5 | **Everything is computed when read.** Nothing new is stored (D4). |
| F6 | **Roles** as areas 1–7: the System Admin, the sales manager and the sales accountant. |

## 5. The rules

"Today" is today in Tehran.

### 5.1 The follow-up items

In this order, which is the order of the groups *(my call)*:

| Kind | One item for each | Date | Amount |
|---|---|---|---|
| «چک برگشتی» | undecided bounced cheque that paid something | its due date | the cheque |
| «تعهد قطعی سررسیدگذشته» | firm obligation due before today | due date | still owed |
| «پیش‌بینی سررسیدگذشته» | forecast due before today | due date | still owed |
| «مغایرت پیش‌فاکتور» | pro-forma with an obligations, invoice or customer mismatch | – | still owed |
| «مغایرت فاکتور» | invoice with its own terms and a mismatch | – | still owed |
| «مغایرت دریافت» | used receipt that is gone, moved or smaller in Nosa | – | as area 6 |
| «مغایرت چک» | line that doesn't match its voucher's cheques | – | the line |
| «مغایرت مرجوعی» | decided return that no longer holds | the return's | the return |
| «پیش‌فاکتور یافت نشد» | pro-forma Nosa dropped, with active obligations | – | still owed |
| «مرجوعی تعیین‌تکلیف‌نشده» | undecided return of one invoice | the return's | the return |
| «فاکتور تبدیل‌نشده» | linked invoice not converted, per pro-forma | the invoice's | its part of the pro-forma |
| «شرایط تسویه ناقص» | approved pro-forma with incomplete terms | – | as area 6 |
| «فاکتور بدون شرایط تسویه» | invoice with an unlinked part and no terms | the invoice's | the unlinked part |
| «دریافت تخصیص‌نیافته» | **customer** with unallocated money | – | the total |
| «پیش‌فاکتور منقضی» | awaiting pro-forma past its validity | validity date | final amount |
| «پیش‌فاکتور نزدیک به پایان اعتبار» | awaiting pro-forma, last three days | validity date | final amount |
| «چک برگشتی در انتظار وصول» | bounced cheque awaiting collection | its due date | the cheque |
| «مشتری بدون کد تفصیلی» | pro-forma that is awaiting, approved or still owes; invoice with terms | – | final amount; still owed for an invoice |
| «تاریخ اعتبار ثبت‌نشده» | awaiting pro-forma with no validity date | – | final amount |
| «مرجوعی فاکتور پیش از شروع» | such a return (area 7 T8) | the return's | the return |

- **The تراز's items are taken as area 6 decides them**, with its order of precedence. So a mismatched
  pro-forma is one item, not also overdue.
- **Items that owe nothing are added** for five kinds: the pro-forma and invoice mismatches, incomplete
  terms, and pro-formas not found. Their amount shows «—». For a bounced cheque that paid nothing there is
  still nothing to decide (area 5 §5.3), so it isn't listed.
- **A pro-forma whose amount changed in Nosa is named as its own page and the تراز name it** (area 2 §5.4):
  «شرایط تسویه ناقص» when its terms no longer cover the amount, «مغایرت پیش‌فاکتور» when they do but its
  obligations don't add up to it. Agreed with the stakeholder on 2026-12-23.
- **Returns differ on purpose.** The تراز lists what the invoice still owes, and nothing for a paid invoice.
  Here every undecided or mismatched return is an item, with the return's own amount.
- **Unallocated money** is what the تراز counts as «تخصیص‌نیافته». A mismatched, bounced or set-aside receipt
  isn't in it, so nothing is asked for twice.
- **An approved, void or closed pro-forma without a validity date isn't listed** *(my call)*. Validity is
  only the customer's time to accept. The pro-forma's own page still flags it.
- **An unconverted invoice is listed whatever its pro-forma's status**, because its goods have shipped. One
  whose part is 0 isn't: there is nothing to convert.
- **The same document can be in several groups**, when each needs its own work. So groups have totals and the
  page has no grand total.

### 5.2 The statement

The account's «تعهدات قطعی» table becomes «صورت‌حساب تعهدات». One table, so that the same obligation isn't
shown twice *(my call)*.

- **Rows:** every active obligation of the customer's pro-formas and invoices, firm and forecast, paid ones
  included, by due date.
- **State:** «تسویه‌شده» when nothing is owed, «سررسیدگذشته» when something is and it was due before today,
  otherwise «باز».
- **Totals**, firm and forecast apart: amount, settled, still owed, and how much of that is overdue. A
  prepayment released by closing (area 7b) shows as «آزادشده».
- **Beside them:** unspent credit and unallocated receipts, with the sentence «اعتبار و دریافت تخصیص‌نیافته از
  این مبالغ کم نشده است.»
- **An obligation this account paid but that is now another customer's**, or whose document Nosa dropped,
  stays in the table, as today. It is marked «در جمع نیامده» and no total counts it.
- **Invoices without terms aren't owed yet** (area 3b I1), so the section says what is missing: «<n> فاکتور
  این مشتری به مبلغ <x> ریال شرایط تسویه ندارد و در این صورت‌حساب نیامده است.»

> Pro-forma 1405090801: 100,000,000, prepayment 30,000,000 due 1405/09/15. Invoice 10347 of 20,000,000 is
> converted. 13,000,000 of a receipt of 20,000,000 is allocated to the prepayment, the other 7,000,000 moved
> to credit. On 1405/10/10:
> - firm: amount 44,000,000, settled 13,000,000, still owed 31,000,000, overdue 17,000,000;
> - forecast: 56,000,000, overdue 0;
> - credit: 7,000,000, not subtracted.

### 5.3 The cheque list

- Every split cheque received since the start date, by due date, whatever its state.
- **Filters:** customer, due-date range and state (area 5's six). It opens on cheques due **from today on**.
  Clearing the range shows all.
- **Totals** of the cheques shown: count and amount, for each state and together.
- A cheque set aside from sales is shown and marked «خارج از فرآیند فروش», and counted apart *(my call)*. The
  تراز doesn't count it either.
- A bounced cheque is in the list and in its state's total. It isn't expected money, and the تراز still
  counts it nowhere.
- Lines whose cheques don't match have no due date, so the page only announces them: «<n> سطر چک به مبلغ <x>
  ریال با چک‌های سند خود نمی‌خواند و در این فهرست نیست.», with a link to that group of «پیگیری‌ها».
- It also says from when it reads: «چک‌های دریافت‌شده پیش از <تاریخ شروع> در این فهرست نیست.»
- There is no bank column: Nosa has none (area 5 §2).

## 6. The pages

```
  پیگیری‌ها
  مشتری [همه مشتریان ▾]   نوع [همه ▾]

  ▾ تعهد قطعی سررسیدگذشته: 2 مورد، 42,000,000 ریال
      با ثبت و تخصیص دریافت در حساب مشتری بسته می شود.
      تاریخ        مشتری          شرح                           مبلغ
      1405/09/15   الکتریک پارس   پیش‌پرداخت · 1405090801        30,000,000
      1405/10/03   پناهنده        قسط 1 · فاکتور 10800           12,000,000
  ▸ فاکتور بدون شرایط تسویه: 1 مورد، 10,000,000 ریال
  ▸ دریافت تخصیص‌نیافته: 1 مورد، 35,000,000 ریال
```

```
  حساب مشتری الکتریک پارس (02/1/002)
  صورت‌حساب تعهدات
             مبلغ          تسویه‌شده     باقی‌مانده    سررسیدگذشته
  قطعی       44,000,000   13,000,000   31,000,000   17,000,000
  پیش‌بینی    56,000,000   —            56,000,000   —
  اعتبار مصرف‌نشده: 7,000,000    تخصیص‌نیافته: 15,000,000

  سررسید       نوع       سند          تعهد         مبلغ         تسویه‌شده    باقی‌مانده   وضعیت
  1405/09/15   قطعی      1405090801   پیش‌پرداخت   30,000,000   13,000,000  17,000,000  سررسیدگذشته
  1405/11/05   پیش‌بینی   1405090801   قسط 1        28,000,000   —           28,000,000  باز
```

```
  چک‌های دریافتی
  مشتری [همه ▾]   سررسید از [1405/10/10]  تا [ ]  [پاک کردن بازه]   وضعیت [همه ▾]
  2 چک، 15,000,000 ریال  ·  واگذارشده: 1 چک، 7,000,000  ·  نزد صندوق: 1 چک، 8,000,000

  سررسید       شماره چک   مشتری          تاریخ دریافت   مبلغ        تخصیص‌نیافته   وضعیت چک     هشدار
  1405/11/02   594227     الکتریک پارس   1405/09/26     8,000,000   8,000,000     نزد صندوق    -
```

- **Follow-ups:** only kinds with items appear. The first group is open and the rest closed; choosing a kind
  opens it. Each group says in one line how its items are closed. Empty: «موردی برای پیگیری نیست.»
- **Links:** a row opens its pro-forma or invoice, else the customer's account. A pro-forma Nosa dropped has
  no page, so its row has no link. Cheques open the customer's account.
- **Within a group**, the oldest date comes first, then the largest amount.
- **Filters stay in the address**, so coming back from an item finds the same list *(my call)*.
- **Menu «مالی»:** «پیگیری‌ها» comes after «تراز فروش», and «چک‌های دریافتی» comes last.
- With Nosa unreachable, the pages show the usual «اطلاعات نوسا در دسترس نیست.» and nothing else.
- Persian, RTL, Jalali, Rial, per root `CLAUDE.md` and `cablan-design-system`.

**Records in use.** Nothing is written, so there is no table, no audit entry, no `DependentsProbe` and no
System Admin exception.

## 7. Approaches considered

**Where the follow-up items come from**
- **A. The تراز's calculation, plus the kinds it doesn't need (chosen).** One rule decides what is overdue or
  mismatched, so the two pages can't disagree.
- **B. Gather the flags the lists already show.** Less new code, but flags have no amounts or due dates, and
  overdue items have no flag at all.
- **C. A stored work item per case.** It would allow "done" and assignees, but Nosa changes without telling
  us, so it needs a sync, which D5 rules out.

**Where the statement lives**
- **A. In the account's obligations table (chosen).** The reader sees receipts and credit beside it.
- **B. A page of its own.** It would repeat most of the account, and fits only a statement that is sent out.

**Where the lists are filtered**
- **A. In the browser (chosen)**, as finance's other lists. Changing a filter costs no Nosa read.
- **B. On the server.** Smaller answers, but every change would read all receipts from Nosa again. If the
  cheque list gets slow as years pass, its date range can move there.

## 8. Shape

- **Domain:** the تراز's function also reports the issues that owe nothing. Two new pure functions: the
  follow-up items, and the statement.
- **Application:** the reading and joining that area 6 does moves to one place, used by the تراز and the
  follow-ups. The تراز's answers don't change.
- **HTTP:** two new `GET`s; the customer account's answer gains the statement.
- **Sales-data port:** one new read, one customer's invoices with an unlinked part. It is 3b's query with a
  customer condition. Nosa stays in its adapter.
- **Nosa load:** follow-ups read what the تراز reads, the cheque list reads receipts only, and an account
  page adds the one read above. Never one per customer or item.
- **Tests:** in-memory data only (D9). The new Nosa condition is checked by hand on staging.

## 9. Gherkin

The plan's Task 1 writes three features under `acceptance-tests/specs/finance/`: `follow-up.feature`,
`customer-statement.feature` and `cheque-list.feature`, with a checkpoint for the user and Sina.

Sina is asked to confirm:
- the order of the groups (§5.1);
- nobody can mark an item as done or hide it (F2);
- the statement is for the team, not for the customer (F1);
- the cheque list opens on cheques due from today, and shows passed-on ones too (§5.3).

## 10. Calls made while writing this (open to correction)

- The order of the groups (§5.1).
- A missing validity date is listed only while a pro-forma awaits approval (§5.1).
- The statement replaces the «تعهدات قطعی» table instead of standing beside it (§5.2).
- Set-aside cheques are shown but counted apart (§5.3).
- Filters stay in the address (§6).

## 11. Open, outside this design

- **The first day will be long.** Every invoice without terms and every unallocated receipt since the start
  date appears at once. The go-live date (area 9) decides how many.
- **«تاریخ اعتبار ثبت‌نشده» may list every awaiting pro-forma**: none of the 8 dated
  2026-10-29 to 2026-12-05 had one. The operating protocol fixes that in Nosa.
- **Area 4b** adds its own kinds when it is designed.
- **A statement for the customer** would be a separate document, without forecasts or flags.

## 12. Left to the builder

Names of functions, files, endpoints and components not pinned in the plan's contract, and the pages' markup
within the design system.

## Scenarios

The scenarios agreed with the stakeholder on 2026-12-22 stand in three new feature files, tagged
`@planned @task-finance-follow-up`:
[follow-up.feature](../../../acceptance-tests/specs/finance/follow-up.feature),
[customer-statement.feature](../../../acceptance-tests/specs/finance/customer-statement.feature) and
[cheque-list.feature](../../../acceptance-tests/specs/finance/cheque-list.feature). They take the place of
the plan's Task 1 Step 1 and its checkpoint (Step 3): the stakeholder's agreement on the card covered the
four points of §9. The tasks that turn them into passing tests are at the end of the
[plan](../plans/2026-12-22-finance-follow-up.md).

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/follow-up.feature | feature | "پیگیری‌ها" | new | - | - |
| acceptance-tests/specs/finance/customer-statement.feature | feature | "صورت‌حساب تعهدات مشتری" | new | - | - |
| acceptance-tests/specs/finance/cheque-list.feature | feature | "فهرست چک‌های دریافتی" | new | - | - |

Notes on how the scenarios read the design:

- **Personas.** As in every finance feature, یاشار is the System Admin (مدیرعامل), فرهادی the sales
  accountant and کریمی the sales manager. «سینا» in the role outlines is the old reporter persona, not the
  Sina named in §9.
- **The statement's document column** is headed «پیش‌فاکتور», as the plan's pinned UI contract says (§6's
  sketch says «سند»); a row of an invoice without a pro-forma shows «-» there, as the existing account
  scenarios do.
- **Zeros.** In the statement's rows a zero settled amount reads «0», so the existing step «تعهدات قطعی
  حساب مشتری … به صورت زیر باشد» keeps its tables (plan Task 9 Step 2). In the totals table and the
  follow-ups a zero reads «—», as the plan's UI contract says.
- **Calls of §10** were shown to the stakeholder as assumptions open to correction and agreed unchanged.
- Background data follow `sales-cash-plan.feature`; today is 1405/10/10.
- **Changed after agreement (2026-12-23, by a question to the stakeholder):** «پیش‌فاکتور تمام پرداخت‌شده‌ای که
  مبلغش در نوسا بالا رفته بی‌مبلغ می آید» expects «شرایط تسویه ناقص», not «مغایرت پیش‌فاکتور». Its terms are a
  fixed amount, and `settlement-terms.feature` already names that case so.

## Handed over to the director

- Must be finished first: #183, #184, #185, #186, #187 (areas 5, 6, 3b, 7 and 7b; this design reads what
  they build, see "Builds on" at the top).
