# Finance area 7b: changes of agreement — design

- **Date:** 2026-12-22
- **Status:** Approach and rules approved 2026-12-22. Calls added while writing are marked *(my call)* and
  listed in §10.
- **Roadmap:** `2026-12-08-finance-sales-receivables-big-picture-design.md`, §6 row 7, split by area 7's
  design (`2026-12-22-finance-sales-returns-design.md`, §9). Where they disagree, this document wins for 7b.
- **Source:** BRD v2.0 (`.tmp/BRD_Cablan_Sales_Business_V2.md`) §4.1, §4.2, §7.3.
- **Builds on:** areas 1–4 (built), then 5 (#183), 6 (#184), 3b (#185) and 7 (#186), which are built first.
- **Plan:** `../plans/2026-12-22-finance-agreement-changes.md`

## 1. Intent

A deal can be cancelled, replaced by a new pro-forma, or extended with extra goods. Area 7b lets a person
record that, so that money already paid isn't lost and no amount is counted under both the old deal and the
new one.

## 2. Where things stand

- **Void is refused once anything is paid** (area 4 §5.7). Someone has to undo each allocation first, then
  move the money to credit.
- **Close keeps the whole prepayment owed**, also the part meant for goods that were never delivered. If a
  new pro-forma covers those goods, that part is counted twice.
- **Nosa doesn't link pro-formas.** Its link field `pr_AdjProformaKey` is empty on all 233 (checked for area
  7, 2026-12-22), so Cablan holds the link.
- **Validity is extended by a new pro-forma** (BRD §4.2), so replacing one that was never approved is a
  normal case.

## 3. Goals, non-goals, anti-goals

**Goals**
- Voiding a paid pro-forma moves what was paid to the customer's credit, in one step.
- Closing one settles the prepayment its invoices didn't use.
- A new pro-forma can replace an old one, with a reason, and the old one ends in the same step.
- A new pro-forma can be recorded as an add-on to another, and offers that one's terms as a start.
- Both pages show the link, and a wrong link can be removed.

**Non-goals**
- Moving an invoice from one pro-forma to another. Issued invoices stay where Nosa links them.
- Stepping back a paid or invoiced pro-forma. It stays refused, as in areas 3 and 4.
- Changing terms after an invoice is converted. That is what a replacement is for.
- One pro-forma replacing several, or several replacing one *(my call)*.
- Paying a customer back in cash. Phase 1 holds no payments.
- A list of linked pro-formas, or a flag on the list page. Area 8 may add one.

**Anti-goals**
- Money counted twice, or credit made from anything but money received or credit spent earlier.
- A payment moved to the new pro-forma without a person deciding it (BRD §4.2).
- An obligation of delivered goods leaving the totals.
- Storing a pro-forma's number, date or amount (D4). A link holds references.

## 4. Decisions

| # | Decision |
|---|---|
| U1 | **A replacement covers only the undelivered rest** (assumed, accepted by the user 2026-12-22; Sina confirms). |
| U2 | **Voiding a paid pro-forma moves its money to credit in the same step.** |
| U3 | **Closing settles the unused prepayment**: the unpaid part leaves the totals, the paid part becomes credit. **This amends BRD §4.1**, which keeps every unpaid firm obligation; Sina confirms. |
| U4 | **Replacing ends the old pro-forma**: void if none of it was invoiced, closed otherwise. |
| U5 | **Nothing is carried over.** The new pro-forma has its own approval and terms, and credit is spent on it with area 4's «تسویه از اعتبار». |
| U6 | **An add-on never changes the original.** |
| U7 | **Removing a link** needs a reason, reopens nothing and moves no money back. |
| U8 | **Roles** as areas 1–7: the System Admin, the sales manager and the sales accountant. |
| U9 | **No System Admin exception** (none was asked for). |

## 5. The rules

### 5.1 Voiding

Voiding an approved pro-forma takes its obligations out, as today. In the same step, everything that paid
them is freed:

- an **allocation** is undone, and the same amount of the same receipt moves to credit. The receipt's used
  total doesn't change, and if it is a cheque that bounces later, area 5 finds it as usual;
- a **credit spend** is undone, so the credit is back.

Refused, and not offered on the page, when:

| Case | Message |
|---|---|
| an invoice is converted (area 3's rule) | area 3's |
| Nosa links an invoice that isn't converted *(my call)* | «ابتدا فاکتورهای این پیش‌فاکتور را تبدیل کنید.» |
| money to be freed came from a cheque with a bounce in force | «چک برگشتی این پیش‌فاکتور هنوز وصول نشده است؛ ابتدا آن را به پرداخت‌نشده برگردانید.» |
| its payments are on another customer's account | area 4's |

- The second row protects delivered goods. Such a pro-forma is converted, then closed.
- The third also covers a cheque marked «در انتظار وصول» *(my call)*: area 5 gives no credit from a cheque
  that hasn't been cashed. Either the payment goes back to unpaid, or the cheque is cashed first.
- Voiding one still awaiting approval has nothing to free and is never blocked by these.

### 5.2 Closing

Let **U** be the prepayment share used by the pro-forma's converted invoices, and **A** the total of its
prepayments. The unused part is **A − U**.

- That much of the prepayments is **released**: no longer owed. The unpaid part goes first, then the paid
  part, each from the last prepayment term backwards *(my call)*.
- Money that paid a released part is freed as in §5.1. Where a payment is only partly freed, the rest stays
  on the obligation. The newest payment is freed first *(my call)*.
- Forecasts go out and the invoices' obligations stay, as today.

> A pro-forma of 100,000,000 with a 30,000,000 prepayment, of which 20,000,000 is paid. An invoice of
> 20,000,000 used 6,000,000 of it and made 14,000,000 firm. Closing releases 24,000,000: 10,000,000 unpaid and
> 14,000,000 paid.
> - The prepayment now holds 6,000,000, paid. The invoice's 14,000,000 is still owed. Credit is 14,000,000.
> - The customer paid 20,000,000 and received goods worth 20,000,000, so what they owe and their credit
>   cancel out. The credit can pay the invoice, or the new pro-forma's prepayment.
> - Had nothing been paid, the prepayment would owe 6,000,000 and the invoice 14,000,000: again 20,000,000.

The released obligation keeps its amount and stays active. Its details say «آزادشده با مختومه شدن», and it
owes that much less.

Refused as §5.1's last three rows, the cheque row only when that cheque's money would be freed. Also refused
when something would be released and the pro-forma has no detail code, because there is no account to record
it on *(my call)*: «این پیش‌فاکتور مشتری مشخصی ندارد؛ ابتدا کد تفصیلی آن را در نوسا اصلاح کنید.»

A return decided earlier (area 7) needs nothing more: it already gave back its invoice's share, and that
share still counts as used.

### 5.3 Reopening

- **A closed one:** the releases are undone, so the whole prepayment is owed again. The credit stays where it
  is, and the user spends it on the prepayment if they want *(my call)*.
- **A void one:** its obligations are made again, as today, unpaid. The credit stays.
- **A replaced one can't be reopened** while the link is there, because the deal would count twice: «این
  پیش‌فاکتور جایگزین شده است؛ ابتدا پیوند جایگزینی را حذف کنید.»

### 5.4 Links

A link is recorded on the **new** pro-forma and points at the old one.

| | Replacement «جایگزین» | Add-on «الحاقیه» |
|---|---|---|
| New pro-forma | awaiting or approved | awaiting or approved |
| Old pro-forma | any status | any but void *(my call)* |
| Reason | required | optional *(my call)* |
| Effect on the old one | ends it (U4); none if already void or closed | none |
| How many | an old one has one replacement | an original has any number of add-ons |

- Both belong to the same customer, by detail code.
- A pro-forma has one link of its own at a time *(my call)*, and links never form a circle.
- An awaiting pro-forma that is replaced becomes void.
- Every refusal of §5.1 or §5.2 also refuses the replacement, with the same message.
- The old one's history says it ended by replacement, with the reason given.
- If the old one was approved and the new one isn't yet, the dialog says: «تا تأیید پیش‌فاکتور جدید و ثبت
  شرایط آن، مبلغی از این توافق در تراز نمی‌آید.» *(my call)*
- The new one's later status doesn't touch the link. If the new deal is voided and the old one stands again,
  a person removes the link and reopens the old one.
- A link can be removed from either page, also when Nosa no longer holds the other pro-forma. Such a
  pro-forma shows by its reference, «در نوسا یافت نشد».

### 5.5 An add-on's terms

While an add-on has no terms, its terms dialog opens with the original's, as an editable proposal. Nothing is
saved until the user saves.

- A percentage and «الباقی» are copied. A fixed amount is scaled by the two final amounts and rounded down;
  if no term is «الباقی», the last term becomes it, so the total is always exact *(my call)*.
- «روش پرداخت» and the days are copied.
- A fixed date is left empty. So is a delivery number the add-on's own schedule doesn't have, because its
  delivery date is independent (BRD §4.2).

> The original: 100,000,000, with 30,000,000 fixed, then 35,000,000 fixed, then «الباقی». An add-on of
> 20,000,000 is offered 6,000,000, 7,000,000 and «الباقی» (7,000,000).

### 5.6 The pages

```
  پیش‌فاکتور 1405100501 · الکتریک پارس · 80,000,000 ریال
  پیوندها
    جایگزین پیش‌فاکتور 1405090801 (مختومه) — تغییر سایز کابل           [حذف پیوند]
                                              [ثبت جایگزینی] [ثبت الحاقیه]   (only with no link)

  پیش‌فاکتور 1405090801
  پیوندها
    جایگزین‌شده با 1405100501 (در انتظار تأیید) — تغییر سایز کابل      [حذف پیوند]
```

```
  ثبت جایگزینی · پیش‌فاکتور 1405100501
    پیش‌فاکتور قبلی [ 1405090801 · 100,000,000 ریال · تأییدشده ▾ ]
    با ثبت، پیش‌فاکتور 1405090801 مختومه می شود.
      پیش‌پرداخت:  آزادشده 24,000,000   به اعتبار مشتری 14,000,000
    به اعتبار مشتری: 14,000,000 ریال
    دلیل [                                   ]
                                                        [انصراف] [ثبت]
```

- The void and close dialogs show the same amounts, one row per prepayment, and nothing extra when there is
  nothing to free or release.
- A pro-forma that can't be chosen is listed with its reason, disabled.
- The history of both pro-formas, the customer's history and the audit log show what happened.
- With Nosa unreachable, the pages show the usual «اطلاعات نوسا در دسترس نیست.»
- Persian, RTL, Jalali, Rial, per root `CLAUDE.md` and `cablan-design-system`.

### 5.7 Changes to the other areas

| Area | Change |
|---|---|
| **1** | Void, close and reopen may also write the customer's account. Reopening a replaced one is refused. |
| **3** | None. Conversions can't change while the pro-forma is closed, so U can't move under a release. |
| **4** | Void is no longer refused because of payments; step back, a terms change and a conversion's undo still are. An obligation's still-owed is its amount less what is settled and what is released. |
| **5** | None. Freed cheque money is an ordinary move to credit of that cheque. |
| **6** | No new column or kind. A released part is owed nowhere. Freed money adds to «اعتبار مصرف‌نشده» and to no column. |
| **3b** | Its warning about a pro-forma not fully invoiced names approved ones only, no longer closed ones (business, 2026-12-23). |
| **7** | None. |

**Records in use.** A link between pro-formas is not a reference that blocks an edit or a delete: a
pro-forma's record is never deleted, and §5.3 states the one move a link blocks. So there is no
`DependentsProbe`.

### 5.8 Stale pages and races

- Void, close and replacement carry the amounts the user was shown (to credit, and released). If either
  changed, the answer is 409 and the page reads again.
- A link carries the new pro-forma's version and the old one's status.
- These writes take area 4's lock on the customer, so a payment, a link and a reopen of the same customer's
  pro-formas never run at the same time.
- Everything one step does is saved together or not at all: both pro-formas, the account and their audit
  entries.

## 6. Approaches considered

**How a closed prepayment stops being owed**
- **A. A release recorded on the customer's account (chosen).** The obligation keeps its amount, payments and
  identity, and every place that asks what is still owed already asks the account. Undoing it on reopen is one
  step.
- **B. Take the prepayment out and make a smaller one.** An obligation with a payment can't go out, so its
  payments would have to be moved to the new one, and back on reopening.
- **C. A released amount on the pro-forma's record.** It would work without a detail code, but still-owed
  would then come from two records in every area.

**Where a link lives**
- **A. On the new pro-forma's record (chosen).** It is that pro-forma's fact, saved with its version and
  history. Finding "replaced by" is one indexed read.
- **B. A record of its own.** One more thing to lock and version, for two references and a reason.
- **C. On both records.** They could disagree.

**When the old one ends**
- **A. In the same step as the link (chosen).** No moment where both deals count.
- **B. When the new one is approved.** The old deal would stay in the plan until then, but an approval would
  then void another pro-forma and move money, which nobody asked for at that moment.

## 7. Shape

- **Domain:** the pro-forma's record gains links. The account gains a settlement kind for releases, which
  settles an obligation and is never credit. What to release, what to free, and the terms proposal are pure
  functions.
- **Sales-data port:** nothing new. Nosa is read before the lock, one query per source per request.
- **Persistence:** finance's own tables, never deleted from. At most one link in force per new pro-forma, and
  one replacement in force per old one, kept by the database too.
- **Audit:** link recorded and removed, on the new pro-forma; money freed and releases undone, on the
  customer's account. Visible to the System Admin only, as the rest of finance.
- **Money** in `bigint` Rial; "today" from the framework clock.
- **Tests:** in-memory data only (D9).

## 8. Gherkin

The plan's Task 1 writes `acceptance-tests/specs/finance/agreement-changes.feature`, with a checkpoint for
the user and Sina. Three existing places change:

- `receipts-and-credit.feature`, the rule on settled obligations: void leaves it, and its two examples on
  closing and on the offered moves change;
- `invoice-conversion.feature`, the example that closes a pro-forma with an unconverted invoice: the invoice
  arrives after the close.

Sina is asked to confirm:
- a replacement covers only the undelivered rest (U1);
- closing drops the prepayment nobody used, and turns the paid part into credit (U3, which changes the BRD);
- the old pro-forma ends when the replacement is recorded, not when the new one is approved (§5.4);
- a pro-forma with an unconverted invoice can't be voided or closed (§5.1).

## 9. Roadmap changes (when this is approved)

- Row 7 narrows to returns, as area 7's design says, and row **7b** is added with this design.
- Area 8 follows.

## 10. Calls made while writing this (open to correction)

- One replacement for one old pro-forma; one link of its own per pro-forma (§3, §5.4).
- Void and close are refused while Nosa links an unconverted invoice (§5.1).
- A cheque awaiting collection blocks freeing its money, not only an undecided one (§5.1).
- Unpaid prepayment is released before paid, last term first; the newest payment is freed first (§5.2).
- Closing with something to release needs a detail code (§5.2).
- Reopening leaves the credit where it is (§5.3).
- A void pro-forma can't get an add-on; an add-on's reason is optional (§5.4).
- The dialog warns when the old deal leaves the plan before the new one enters it (§5.4).
- Fixed amounts are scaled in an add-on's proposal; fixed dates are left empty (§5.5).

## 11. Open, outside this design

- **If a replacement ever covers the whole order again**, issued invoices would have to move to the new
  pro-forma. That needs a design of its own.

## 12. Left to the builder

Names of records, tables, endpoints, events and components; the order of refusal checks (pinned in the plan's
contract); the dialogs' markup within the design system.

## Scenarios

The business rules of this design are written as executable scenarios. They were agreed with the stakeholder
in the Director chat when the task was adopted. Every new or changed block is tagged
`@planned @task-finance-agreement-changes` until it is built. The tasks that build them are at the end of
[the plan](../plans/2026-12-22-finance-agreement-changes.md).

- [agreement-changes.feature](../../../acceptance-tests/specs/finance/agreement-changes.feature): the whole new
  feature (§5.1–§5.7). It covers void and close of a paid pro-forma, the blocks on unconverted invoices and
  unresolved bounced cheques, release on close, reopening, replacement, add-on, the links on both pages and in
  the history, the stale-write guard and the roles.
- [receipts-and-credit.feature](../../../acceptance-tests/specs/finance/receipts-and-credit.feature): area 4's
  rule on pro-formas with a settled obligation changes. Void is taken out of what it refuses. The close example
  now releases the unused prepayment and moves its paid part to credit (§5.2). The offered moves become
  «ابطال، مختومه کردن». The example «پس از برگشت تسویه‌ها پیش‌فاکتور باطل می شود» is dropped.
- [invoice-conversion.feature](../../../acceptance-tests/specs/finance/invoice-conversion.feature): the outline
  «تبدیل فاکتور پذیرفته نمی شود» loses its "closed" row. That row would now need the invoice converted before
  the close (§5.1). It becomes its own scenario: an invoice that arrives after the close is not converted until
  the pro-forma is reopened.

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/agreement-changes.feature | feature | "تغییر توافق: ابطال و مختومه کردن پیش‌فاکتور پرداخت‌شده، جایگزین و الحاقیه" | new | - | - |
| acceptance-tests/specs/finance/receipts-and-credit.feature | rule | "پیش‌فاکتوری که تعهد تسویه‌شده دارد تا برگشت تسویه‌ها به در انتظار تأیید برنمی گردد، شرایط تسویه‌اش تغییر نمی کند و تبدیل فاکتورش برنمی گردد، ولی باطل یا مختومه می شود" | changed | - | "پیش‌فاکتوری که تعهد تسویه‌شده دارد تا برگشت تسویه‌ها باطل نمی شود، به در انتظار تأیید برنمی گردد، شرایط تسویه‌اش تغییر نمی کند و تبدیل فاکتورش برنمی گردد" |
| acceptance-tests/specs/finance/invoice-conversion.feature | scenario | "تبدیل فاکتور پیش‌فاکتور تأییدنشده، ناقص، مغایر یا تکراری پذیرفته نمی شود" | changed | "فقط فاکتور پیش‌فاکتور تأییدشده‌ای که شرایط تسویه‌اش کامل است و با مبلغ نهایی نوسا مغایرت ندارد تبدیل می شود" | "تبدیل فاکتور پذیرفته نمی شود" in rule "فقط فاکتور پیش‌فاکتور تأییدشده‌ای که شرایط تسویه‌اش کامل است و با مبلغ نهایی نوسا مغایرت ندارد تبدیل می شود" |
| acceptance-tests/specs/finance/invoice-conversion.feature | scenario | "فاکتوری که پس از مختومه شدن رسیده تا بازگشایی تبدیل نمی شود" | new | "فقط فاکتور پیش‌فاکتور تأییدشده‌ای که شرایط تسویه‌اش کامل است و با مبلغ نهایی نوسا مغایرت ندارد تبدیل می شود" | - |

Steps that no other file defines are pending in
`acceptance-tests/step-definitions/finance/finance-agreement-changes.planned.steps.ts`.

## Handed over to the director

- Must be finished first: #183, #184, #185, #186

  This design builds on the obligation sources, the cheque bounce and decision rules, and the return
  settlement kinds of those areas (the plan's Global Constraints).
- Settled through a question while building (business, 2026-12-23): row 3 of the outline «هشدار پیش‌فاکتوری که
  هنوز کامل فاکتور نشده» in `invoices-without-proforma.feature` closed 1405090801 while invoice 10801 was still
  unconverted, which §5.1 refuses. The warning now names approved pro-formas only: the row is gone, the rule's
  name says «تأییدشده», and «پیش‌فاکتور مختومه هشدار نمی گیرد» is new.
