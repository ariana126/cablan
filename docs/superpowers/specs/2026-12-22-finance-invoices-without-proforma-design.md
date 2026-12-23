# Finance area 3b: invoices without a pro-forma — design

- **Date:** 2026-12-22
- **Status:** Approach and behaviour approved in the brainstorm, 2026-12-22. Calls added while writing are
  marked *(my call)* and listed in §10.
- **Roadmap:** `2026-12-08-finance-sales-receivables-big-picture-design.md`, §6 row 3b. Where the two
  disagree, this document wins for area 3b.
- **Source:** BRD v2.0 (`.tmp/BRD_Cablan_Sales_Business_V2.md`) §5.2, §6.1, §8.
- **Builds on:** areas 1–4 (built), then area 5 (#183) and area 6 (#184), which are designed and are built
  first. §5.7 changes one agreed scenario of area 6.
- **Plan:** `../plans/2026-12-22-finance-invoices-without-proforma.md`

## 1. Intent

Finance knows what a customer owes only when the sale came from a pro-forma. Most sales don't. Area 3b
lets an authorised user record what was really agreed for such an invoice (BRD §6.1). The invoice then
becomes firm obligations that are paid like any other, and «تعهد قطعی» in the تراز becomes real.

## 2. What Nosa holds (checked 2026-12-22, read-only, invoices from 2026-10-01)

- **92 of 93 sales invoices have no line linked to a series-20 pro-forma.** Together they are worth
  1,852,949,940,710 Rial. The other one is wholly linked; none is partly linked yet.
- **Nosa doesn't hold the terms.** Every invoice's payment method is «نقدی», and every invoice's
  description is empty. No due date was found on the invoice.
- **Every one has a customer with a detail code**, through `sart_CustKey` → `_InvCenters` → `_Dets`.
- **Two are worth 1 and 7 Rial.** They are treated like any other.
- **Some fulfil a pro-forma without being linked to it.** Invoice 5132 matches pro-forma 1405090201
  (area 3 §2). Cablan can't tell these from separate sales.
- The database's compatibility level is 110, so `STRING_SPLIT` and `OPENJSON` are not available.

## 3. Goals, non-goals, anti-goals

**Goals**
- A list of the invoices with no pro-forma, showing which still need terms.
- Terms per invoice, which become firm obligations as soon as they are saved.
- Those obligations are settled from receipts and credit on the customer's account, as in area 4.
- They appear in the تراز.

**Non-goals**
- Terms for several invoices at once (user, 2026-12-22).
- Linking an invoice to a pro-forma: the link is Nosa's alone (area 3, C1).
- Returns and price corrections (area 7), copper (4b), the follow-up inbox (area 8), invoices from before
  the start date (area 9).
- Different terms for different lines of an invoice.

**Anti-goals**
- **The same sale owed twice**: through its own terms and through a pro-forma's conversion.
- An obligation created by a read, a job or a sync (D5).
- An obligation that something was paid against leaving the totals (area 4 §5.7).
- Storing an invoice's number, date, amount or customer (D4). Cablan stores the terms, the obligations and
  the invoice's opaque reference.

## 4. Decisions

| # | Decision |
|---|---|
| I1 | **An invoice counts as owed only once someone enters its terms** (user, 2026-12-22). Until then it is listed as «بدون شرایط تسویه» and the تراز says how much is missing. |
| I2 | **A customer's pro-forma that is still open raises a warning, never a refusal** (user, 2026-12-22, asked about open forecasts; widened in §5.5, my call). |
| I3 | **One invoice at a time** (user, 2026-12-22). |
| I4 | **Terms cover the invoice's unlinked part**: its lines with no series-20 pro-forma dated from the start date on. The rest belongs to area 3. A line of an older pro-forma counts as unlinked, because finance can't see that pro-forma (D11) and could never convert the line. |
| I5 | **Terms must add up exactly.** Unlike a pro-forma's, they can't be saved incomplete: the goods have shipped, so all of it is owed. |
| I6 | **Changing or removing terms** needs a reason, and is refused while anything is paid against them. |
| I7 | **Roles** as areas 1–4: the System Admin, the sales manager and the sales accountant. |
| I8 | **No System Admin exception** (none was asked for). |

## 5. The rules

### 5.1 The list

It holds every sales invoice from the start date on with an unlinked part above zero, and every invoice
with terms in force, even if Nosa has since linked it, moved it before the start date or dropped it.

| Status | When |
|---|---|
| «بدون شرایط تسویه» | no terms in force |
| «دارای شرایط تسویه» | terms in force |

### 5.2 Terms

One or more instalments, in the user's order, titled «قسط 1», «قسط 2» and so on. Each has:
- an amount: Rials, a whole percentage, or the remainder (at most one);
- one or more payment methods, from the same four as area 2;
- a due date: a fixed date, or N days after the invoice's date, 0 allowed.

There is no prepayment, approval or delivery: the goods have already gone. Percentages round as in area 2.

Refused: a total that differs from the unlinked amount; other instalments that leave the remainder nothing or
less; an instalment that comes to zero; two remainders; a fixed date before the invoice's date.

**«کل مبلغ در تاریخ فاکتور»** fills the form with one instalment: the remainder, cash or transfer, 0 days
after the invoice. The user can still change it, and still presses «ثبت».

### 5.3 Saving

- Each instalment becomes one active firm obligation.
- The save carries the version and the unlinked amount the user saw. If either has changed: 409, and the
  page reads again.
- Saving again takes every obligation of the invoice out («خارج از محاسبه») and derives new ones.
- Removing the terms takes them all out. The invoice is again «بدون شرایط تسویه».
- Both need a reason. The first save doesn't, nor does the first save after a removal.
- Both are refused while any of its obligations has an active settlement: «این تعهد تسویه شده است؛ ابتدا
  تخصیص‌های آن را برگردانید.»
- Nothing is deleted. The invoice's history lists every save and removal, and each lands in the audit log.
- Removing works even when Nosa no longer holds the invoice; that is how such a case is closed.

### 5.4 Never owed twice

| Situation | What happens |
|---|---|
| **Terms in force, then Nosa links the invoice to a pro-forma.** Converting it there would count it again. | The conversion is refused when it, the invoice's other active conversions and the terms in force add up to more than the invoice: «این فاکتور شرایط تسویه جداگانه دارد؛ ابتدا آن را در «فاکتورهای بدون پیش‌فاکتور» اصلاح یا حذف کنید.» |
| **Converted on a pro-forma, then Nosa drops the link.** The invoice now looks unlinked. | Saving terms is refused while the active conversions and the unlinked part add up to more than the invoice: «این فاکتور روی یک پیش‌فاکتور تبدیل شده است؛ ابتدا آن تبدیل را برگردانید.» |
| **Never linked, though it fulfils a pro-forma.** | The warning of §5.5. Only a person can know. |

A save of terms and a conversion of the same invoice never run at the same time.

### 5.5 The warning

Shown on the invoice's page and in the terms dialog when the same customer has an approved or closed
pro-forma that isn't fully invoiced yet. It names each one with the part not invoiced: its active obligations
less the invoices converted on it. Forecasts alone would miss a prepaid or a closed pro-forma, whose
prepayment is firm and stays owed.

*Changed by area 7b (business, 2026-12-23):* only an approved pro-forma is named. Closing now releases the
prepayment no invoice used, so nothing uninvoiced of a closed one is still owed.

> «این مشتری پیش‌فاکتوری دارد که هنوز کامل فاکتور نشده است: 1405090201 (12,117,600,000 ریال). اگر این
> فاکتور بابت آن است، ابتدا ارتباط آن‌ها را در نوسا درست کنید تا فروش دو بار حساب نشود.»

### 5.6 Flags (computed when read)

| Flag | When |
|---|---|
| «مغایرت فاکتور» | terms are in force, and what they give against Nosa's invoice today differs from the active obligations, in amount or due date; or the invoice is gone, before the start date, or wholly linked |
| «مغایرت مشتری» | something was paid from an account other than the invoice's customer's now (area 4 §5.6) |
| «مشتری بدون کد تفصیلی» | the customer has no detail code. Terms can be entered, but nothing can be paid against them. |
| «چک برگشتی», «چک برگشتی در انتظار وصول» | a bounced cheque is allocated to one of its obligations, as area 5 flags a pro-forma |

«مغایرت فاکتور» is fixed by saving the terms again, or by removing them.

### 5.7 Changes to the other areas

- **Customer account (area 4).** It lists the invoice's obligations with the pro-formas', and receipts and
  credit settle both. A customer known only through an invoice with terms has an account. An invoice paid
  from one customer's account can't also be paid from another's. An invoice Nosa linked after its terms were
  entered can still be paid until someone removes them, as a mismatched pro-forma can.
- **Pro-forma page (area 3).** The refusal of §5.4.
- **تراز (area 6).**
  - An invoice's obligations count in «تعهد قطعی», or are listed as «تعهد قطعی سررسیدگذشته», like any firm
    obligation. They link to the invoice's page.
  - A flagged invoice («مغایرت فاکتور» or «مغایرت مشتری») leaves the plan whole. It is listed as «مغایرت
    فاکتور» with what it still owes.
  - The notice now counts only invoices without terms, and links to the list:
    «<n> فاکتور به مبلغ <x> ریال شرایط تسویه ندارد و در تعهد قطعی نیامده است.»
    With one customer chosen, it counts only that customer's. This replaces the agreed sentence «… پیش‌فاکتور ندارد …», so one scenario of `sales-cash-plan.feature`
    changes with it.
- **Records in use.** An invoice belongs to Nosa, and its terms are protected by I6, so there is no
  `DependentsProbe`, as in areas 1–4.

### 5.8 The pages

```
  فاکتورهای بدون پیش‌فاکتور
  وضعیت [بدون شرایط تسویه ▾]    جستجو [ شماره، مشتری یا کد تفصیلی ]
  2 فاکتور بدون شرایط تسویه، به مبلغ 60,000,000 ریال

  شماره   تاریخ        مشتری          مبلغ بدون پیش‌فاکتور   باقی‌مانده    وضعیت               هشدار
  10800   1405/10/03   پناهنده        50,000,000            -            بدون شرایط تسویه     -
  10801   1405/10/04   الکتریک پارس   10,000,000            -            بدون شرایط تسویه     -
```

```
  فاکتور 10800 · پناهنده (02/5/700)
  تاریخ 1405/10/03    مبلغ کل 50,000,000    مبلغ بدون پیش‌فاکتور 50,000,000
  [ثبت شرایط تسویه]

  تعهدات
  تعهد    مبلغ          سررسید       روش پرداخت   تسویه‌شده   باقی‌مانده   وضعیت
  قسط 1   20,000,000   1405/10/03   نقد/واریز     0          20,000,000   فعال
  قسط 2   30,000,000   1405/12/03   چک            0          30,000,000   فعال

  سابقه (newest first: who, when, what, reason)
```

- The list opens on «بدون شرایط تسویه», newest first. A whole row opens its invoice.
- Paying happens on the customer's account, which the invoice's page links to.
- With Nosa unreachable, both pages show the usual «اطلاعات نوسا در دسترس نیست.»
- Persian, RTL, Jalali, Rial, per root `CLAUDE.md` and `cablan-design-system`.

## 6. Approaches considered

**Where an invoice's terms live**
- **A. A record of their own per invoice (chosen).** It holds its terms, obligations and history, so a save
  is one transaction. Area 4 has to learn that an obligation can belong to an invoice.
- **B. Treat the invoice as an approved pro-forma.** Area 4 and the تراز would work almost unchanged, but the
  record would carry approval, validity, deliveries and forecasts that mean nothing here, and every rule of
  areas 1–3 would need an exception.
- **C. Inside the customer's account.** One lock and one version, but an invoice's customer can change in
  Nosa, and every terms save would contend with every payment of that customer.

**When an invoice becomes owed**
- **A. When terms are entered (chosen, user).**
- **B. At once, due on the invoice date.** No work, but every unpaid invoice is overdue the next day, and the
  تراز leaves overdue amounts out.

## 7. Shape

- **Sales-data port:** area 6's read of unlinked invoices also gives each invoice's total, and one new read
  answers invoices by reference. Nosa stays in its adapter.
- **Domain:** a new aggregate per invoice. The amount arithmetic of area 2's terms is shared, not copied.
  Area 4's settlement names an obligation by its document, a pro-forma or an invoice.
- **Persistence:** finance's own tables; a settlement points at a pro-forma's obligation or an invoice's,
  never both.
- **Concurrency:** a lock per invoice, taken by a terms save, a removal, a conversion and every payment
  against the invoice.
- **Nosa load:** no query per invoice or per customer. An account page adds one read, only when some
  invoice has terms or the account's records name one.
- **Tests:** in-memory data only (D9). The Nosa queries are checked by hand on staging.

## 8. Gherkin

The plan's Task 1 writes `acceptance-tests/specs/finance/invoices-without-proforma.feature`, with a
checkpoint for the user and Sina. Sina is asked to confirm:
- an invoice isn't owed until its terms are entered (I1);
- terms must add up exactly, with no incomplete save (I5);
- a warning is enough when the customer has a pro-forma not fully invoiced (I2, §5.5);
- the new sentence in the تراز (§5.7).

## 9. Open, outside this design

- **The backlog.** Each of the 92 invoices needs a person's entry unless go-live starts later (area 9).
  If that proves too slow, entering terms for several at once is the next step.
- **Invoices already paid** still need terms before their receipts can be allocated.
- **Area 7** will apply returns and price corrections to these obligations too.

## 10. Calls made while writing this (open to correction)

- A conversion is refused while the invoice has its own terms, and terms are refused while it is still
  converted (§5.4).
- A changed invoice date also raises «مغایرت فاکتور», because due dates may follow it (§5.6).
- The warning covers prepaid and closed pro-formas too, not only open forecasts (§5.5).
- A line of a pro-forma from before the start date counts as unlinked (I4). Otherwise its sale would appear
  nowhere.
- Area 5's bounced-cheque flags show on invoices too (§5.6).
- An invoice linked after its terms were entered can still be paid (§5.7).
- An instalment that comes to zero is refused (§5.2).
- The shortcut fills the form and doesn't save by itself (§5.2).
- Terms may be entered for a customer without a detail code (§5.6).
- The list opens on invoices without terms (§5.8).

## Scenarios

The agreed scenarios are in
[invoices-without-proforma.feature](../../../acceptance-tests/specs/finance/invoices-without-proforma.feature),
tagged `@planned @task-finance-invoices-without-proforma` until they pass. The
[plan](../plans/2026-12-22-finance-invoices-without-proforma.md) builds them in its Tasks 10, S1 and S2.

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/invoices-without-proforma.feature | feature | "شرایط تسویه فاکتورهای بدون پیش‌فاکتور" | new | - | - |

Notes on the scenarios, settled while agreeing them:

- The new sentence of the تراز (§5.7) is a scenario of the new feature, not a change to
  `sales-cash-plan.feature`: that file belongs to the task `finance-sales-cash-plan`, which was already
  picked. Its old scenario, «… پیش‌فاکتور ندارد …», is changed when this task is built (plan Task 1,
  Step 2, and Task S2).
- An overdue instalment of an invoice is described in the list of items needing a decision as
  «قسط 1 · فاکتور 10800», like a pro-forma's «پیش‌پرداخت · 1405090801».
- Terms are given in the scenarios as `| مبلغ | روش پرداخت | سررسید |`, with due dates «N روز پس از فاکتور»
  or «تاریخ …».
- The flags «مشتری بدون کد تفصیلی», «چک برگشتی» and «چک برگشتی در انتظار وصول» (§5.6) have no scenario of
  their own; unit tests cover them.

Changed through a question while building (business, 2026-12-22):

- «هشدار پیش‌فاکتوری که هنوز کامل فاکتور نشده», third example: a closed pro-forma is named with what it
  still owes, 30,000,000, not its original 100,000,000. That is §5.5's rule: closing takes the forecasts out.
- «پس از ثبت شرایط تسویه، قسط‌های فاکتور در تراز می آیند و فاکتور از پیغام بیرون می رود»: on one customer's
  plan the notice counts only that customer's invoices, as area 6 §4.6 does with everything else. The
  scenario now checks that it is absent there, and counts 10801 on the plan of all customers.

## Handed over to the director

- Must be finished first: #184
