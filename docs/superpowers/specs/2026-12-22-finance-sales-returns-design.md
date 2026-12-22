# Finance area 7: sales returns — design

- **Date:** 2026-12-22
- **Status:** Approved 2026-12-22. Calls added while writing are marked *(my call)* and listed in §10.
- **Roadmap:** `2026-12-08-finance-sales-receivables-big-picture-design.md`, §6 row 7. Where the two
  disagree, this document wins for area 7 (it narrows row 7: see T1, T2 and §9).
- **Source:** BRD v2.0 (`.tmp/BRD_Cablan_Sales_Business_V2.md`) §3.4, §6.3, §7.3, §8.
- **Builds on:** areas 1–4 (built), then areas 5 (#183), 6 (#184) and 3b, which are designed and are built
  first.
- **Plan:** `../plans/2026-12-22-finance-sales-returns.md`

## 1. Intent

When a customer sends goods back, they no longer owe for them. Nosa records the return; Cablan still shows
the whole invoice as owed. Area 7 lets a person decide what each return does: which of the invoice's unpaid
obligations it reduces, how much becomes the customer's credit, and whether the goods are expected to be
sold again on the same pro-forma. No money is counted twice, and a return is never money received.

## 2. What Nosa holds (checked 2026-12-22, read-only, documents since 2026-04-05)

- **A return is a sales document of kind 1** (`_SalesArts.sart_DocKind = 1`), with its number in
  `sart_Series` and its date in `_Arts.art_Date`. There is one so far: 7811, 2026-09-20, 21,975,770,000
  Rial. **None falls in finance's period yet** (from 2026-10-01).
- **Each line names what it returns.** `_SalesTranses.str_InvTransKey` → the goods-return line
  `_InvTranses` → `itr_DiffRefKey` → the original goods-issue line → that line's invoice line. All 10 lines
  resolve, and no goods line is on two invoice lines.
- **One return can cover several invoices**: 7811 covers 10259 (17,553,270,000) and 10263 (4,422,500,000).
- **The pro-forma** is reached from the original goods line by area 3's path. 7811 has none.
- **Amounts** use the invoice's formula (price − discount + tax + fare) and are positive. The lines of 7811
  add up to its ledger line.
- **A return credits the customer on `1/103/01/01`**, in its own voucher. Area 4 reads every credit line of
  that account as a receipt, so **the next return would be read as cash**: «نقد/واریز» on the customer's
  account and «وصول‌شده» in the تراز. No sales document of kind 0 has such a line.
- **Goods can come back with no sales return**: some goods-return lines have no sales line. They change no
  amount owed and are ignored.
- **Price corrections have no document.** The office edits the invoice itself (user, 2026-12-22).

## 3. Goals, non-goals, anti-goals

**Goals**
- A return is never a receipt, from the day this area ships.
- Every return is shown on its invoices and its customer's account until someone decides it.
- A decision reduces the invoice's unpaid obligations, and turns the rest into credit.
- On an open pro-forma, the user may put the returned amount back into forecast.
- A decision can be undone, with a reason.

**Non-goals**
- **Price corrections.** An edited invoice already raises «مغایرت فاکتور» (areas 3 and 3b). It is fixed by
  undoing the conversion and converting again, or by saving the terms again. Both let the user choose the
  instalment that changes.
- Voiding a paid pro-forma, replacement and add-on pro-formas: area 7b, designed next.
- Returns of invoices dated before the start date: shown, but decided in area 9 (T8).
- Refunding a customer in cash: a payment, which phase 1 doesn't hold (§11).
- Recording or editing a return: that is Nosa's.

**Anti-goals**
- A return counted as money received, in any total.
- A return used for more than its amount: reduction + credit always equals it exactly.
- A decision made by a read, a job or a sync (D5).
- Storing a return's number, date or description (D4). Cablan stores references and the amounts it applied.

## 4. Decisions

| # | Decision |
|---|---|
| T1 | **Area 7 is returns only**; pro-forma changes become area 7b (user, 2026-12-22). |
| T2 | **Price corrections need nothing new**, because the office edits the invoice (user, 2026-12-22). |
| T3 | **A return part** is what one return takes from one invoice, for one pro-forma or for none. It is decided whole, in one step. |
| T4 | **Unpaid obligations first, credit for the rest** (approved). The user chooses which obligations shrink, not how much goes to credit. |
| T5 | **Back to forecast is the user's choice**, only while the pro-forma is approved (BRD §6.3). |
| T6 | **Credit from a return is not a receipt.** It can be spent like any credit, and is never a source in the تراز. |
| T7 | **Undo is whole**, needs a reason, and is refused once its credit is spent or its forecast has been invoiced. |
| T8 | **A return of an invoice from before the start date** is flagged and can't be decided until area 9 (D11). |
| T9 | **Roles** as areas 1–4: the System Admin, the sales manager and the sales accountant. |
| T10 | **No System Admin exception** (none was asked for). |

## 5. The rules

### 5.1 Reading returns

- A return counts when it is dated on or after the start date. Its lines are grouped into parts (T3); a
  part's amount is the sum of its lines.
- A part's customer is the return's, read the way area 3b reads an invoice's.
- A line whose original invoice line can't be found makes a part with no invoice. It can't be decided. It
  is flagged like T8's.
- **Receipts leave out every credit line in a return's own voucher.** This changes area 4 §5.1.

### 5.2 When a part can be decided

| The part is | Needs |
|---|---|
| for a pro-forma | an active conversion of that invoice on that pro-forma, which is approved or closed |
| for no pro-forma | terms in force on that invoice (3b) |

Otherwise the button isn't offered and the page says why: «ابتدا فاکتور را تبدیل کنید.» or «ابتدا شرایط
تسویه فاکتور را ثبت کنید.» The invoice is entered whole and the return then reduces it *(my call)*.

Also refused: an obligation of that invoice paid by a cheque that bounced and still awaits a decision
(area 5), «ابتدا درباره چک برگشتی این فاکتور تصمیم بگیرید.», because the return would turn that cheque's
money into credit *(my call)*; a customer with no detail code; a part already decided; a return customer who isn't the
invoice's customer; area 4's rule against settling one document from two accounts.

### 5.3 The decision

For a part of amount **R**, let **W** be what that invoice's active obligations still owe, for that
pro-forma or in its own terms.

- **Reduction** = min(R, W). The user spreads it over those obligations, none beyond what it still owes.
  The dialog proposes the latest due date first *(my call)*.
- **Credit** = R − reduction. It goes to the customer's credit in the same step.
- **Back to forecast** (optional): an amount from 1 to R and a date on or after the return's *(my call)*. It
  creates one forecast on the pro-forma, «پیش‌بینی مرجوعی 7811», with the last instalment's payment methods
  (the last prepayment term's if there is no instalment).
- **Reason:** not required, as for an allocation *(my call)*.

A reduced obligation keeps its amount and stays in the totals: the return **settles** part of it, as a
receipt would. «باقی‌مانده» falls, and its details name the return.

**Why back to forecast may be all of R**, even the part that was prepayment share: the share the returned
invoice used stays used. A later invoice still takes its share by area 3's formula, unchanged, but the
prepayment runs out sooner, so the later invoices together make that much more firm. The totals agree once
everything is invoiced.

> Pro-forma of 100,000,000: 30,000,000 prepayment, paid, and forecasts of 70,000,000. An invoice of
> 20,000,000 took a 6,000,000 share and made 14,000,000 firm, unpaid; forecasts are now 56,000,000. All of it
> is returned. Reduction 14,000,000, credit 6,000,000.
> - Goods will be sent again: 20,000,000 goes back to forecast. Still to come: 76,000,000 less 6,000,000
>   credit = 70,000,000, which with the 30,000,000 paid is the whole pro-forma.
> - They won't: still to come is 56,000,000 less 6,000,000 = 50,000,000, which with the 30,000,000 paid is
>   the 80,000,000 of goods the customer keeps.

If the prepayment is unpaid, its own obligation still owes 30,000,000 and the 6,000,000 credit can be spent
on it. Spending credit on any other obligation is area 4's «تسویه از اعتبار», unchanged.

### 5.4 Undo

All of a decision is undone together: the obligations owe the amount again, the credit is withdrawn, and the
returned forecast goes out («خارج از محاسبه — برگشت تصمیم مرجوعی»). Refused when:
- the credit balance is now below the credit it brought: «این اعتبار خرج شده است؛ ابتدا مصرف آن را
  برگردانید.»
- an active conversion has shrunk its forecast: «پیش‌بینی این مرجوعی در تبدیل فاکتور مصرف شده است؛ ابتدا آن
  تبدیل را برگردانید.»
- no reason is given, or it is already undone.

It works even when Nosa no longer holds the return. Nothing is deleted, and the part can be decided again.

### 5.5 Flags (computed when read)

| Flag | When | Shown on |
|---|---|---|
| «مرجوعی تعیین‌تکلیف‌نشده» | a part has no decision in force | the pro-forma or the invoice (list and page), the customer's account (list and page) |
| «مغایرت مرجوعی» | a decision is in force, but Nosa no longer holds the part, or gives it another amount or customer; or it gave credit and the invoice's obligations owe money again | the same |
| «مرجوعی فاکتور پیش از شروع» | T8, or a part with no invoice | the customer's account only |

The last case happens when a payment is undone, or a cheque bounces and goes back to unpaid, after the
decision *(my call)*. Unpaid obligations come first (T4), so that credit should have reduced them. The flag
also clears if the obligations are paid, from that credit or otherwise.

A mismatch is fixed by undoing the decision and deciding again. A part that moved to another document
appears there as undecided.

### 5.6 Changes to the other areas

| Area | Change |
|---|---|
| **1** (moves) | None. Closing takes the returned forecast out like any other; reopening brings it back if its decision is still in force. |
| **2** (deliveries) | A returned forecast follows no delivery, so changing one never moves it. |
| **2** («مغایرت مبلغ با تعهدات») | The active total is compared after taking off the amounts put back into forecast by decisions in force, as area 3 takes off a conversion's surplus. Filling a missing obligation uses the same total. |
| **3** (convert) | A returned forecast can shrink like any other. The proposal uses it after the instalments' own forecasts, oldest return first *(my call)*. |
| **3** (undo a conversion), **3b** (change or remove terms) | Refused while a return of that invoice is decided: «برای این فاکتور مرجوعی تعیین تکلیف شده است؛ ابتدا آن تصمیم را برگردانید.» |
| **4** (receipts) | Returns leave the receipts (§5.1). An allocation already made to such a line shows «مغایرت دریافت». None exists today. |
| **4** (credit) | Balance = opening credit + moves in + **credit from returns** − spends. |
| **4** (settled) | An obligation's settled amount includes the returns that reduced it. |

**تراز (area 6).**
- A return is in no column, and credit from it is no source.
- While a part is undecided or mismatched, what its invoice's obligations still owe on that document leaves
  «تعهد قطعی». It is listed under «نیازمند تعیین تکلیف» as the flag's name, with that amount, linking to the
  customer's account *(my call)*. The pro-forma's other obligations stay in the plan.
- Order for one document: area 6's «یافت نشد», mismatch and incomplete terms first, then this, then overdue.
- An invoice that owes nothing isn't listed there; its return is still flagged on the customer's account.
- «اعتبار مصرف‌نشده» includes credit from returns, which may never have been received as money (an unpaid
  prepayment, say). So area 6's sentence (§4.2) changes *(my call)*, and with it the scenario of
  `sales-cash-plan.feature` that quotes it: «این مبلغ پیش‌تر دریافت شده یا بابت مرجوعی به اعتبار مشتری آمده،
  ولی هنوز تعهدی را تسویه نکرده است. تا وقتی تخصیص نیابد، تعهد مربوط به آن هم در تراز می‌ماند.»

**Records in use.** A return belongs to Nosa and a decision is never edited, so there is no
`DependentsProbe`.

### 5.7 The pages

Deciding happens on the customer's account, where receipts are allocated. The pro-forma's and the invoice's
pages show the return and link there.

```
  حساب مشتری · حاج اصغر (02/5/647)
  مرجوعی‌ها
  شماره  تاریخ        فاکتور   پیش‌فاکتور    مبلغ          کسر از تعهد   به اعتبار   وضعیت
  7811   1405/10/20   10412   1405090801   20,000,000   —            —          تعیین‌تکلیف‌نشده  [تعیین تکلیف]
  7790   1405/10/12   10800   -            5,000,000    5,000,000    0          تعیین‌شده        [برگشت تصمیم]
```

```
  تعیین تکلیف مرجوعی 7811 · فاکتور 10412                      مبلغ مرجوعی: 20,000,000
  کسر از تعهدات این فاکتور (مجموع باید 14,000,000 باشد)
    قسط 1   باقی‌مانده 7,000,000   سررسید 1405/11/01   [ 7,000,000 ]
    قسط 2   باقی‌مانده 7,000,000   سررسید 1405/12/01   [ 7,000,000 ]
  به اعتبار مشتری: 6,000,000
  [ ] کالا دوباره فروخته می‌شود؛ به پیش‌بینی برگردد    مبلغ [ 20,000,000 ]   تاریخ [          ]
                                                              [انصراف] [ثبت]
```

- The forecast row appears only for an approved pro-forma, and starts unticked.
- The pro-forma's «فاکتورها» and the invoice's page show «مرجوعی: 7811 (20,000,000 ریال)» under the invoice,
  with its status.
- The customer's history and the audit log show each decision and undo. The pro-forma's history also shows
  them when they touch its forecasts.
- A return Nosa no longer holds shows by its reference, «در نوسا یافت نشد».
- With Nosa unreachable, the pages show the usual «اطلاعات نوسا در دسترس نیست.»
- Persian, RTL, Jalali, Rial, per root `CLAUDE.md` and `cablan-design-system`.

### 5.8 Stale pages and races

A decision carries the versions of the customer's account and, when it touches forecasts, of the
pro-forma, plus the part's amount the user saw. An undo carries the versions. If any changed: 409, and the
page reads again. A decision, an undo, a conversion, a terms save and a payment on the same invoice never run
at the same time.

## 6. Approaches considered

**What a return does to an obligation**
- **A. It settles part of it, from the customer's account (chosen).** Reduction, credit, undo and "never used
  twice" are what the account already guards for receipts. Obligations keep their amounts, and part-paid ones
  work as they are.
- **B. Take the obligation out and create a smaller one.** That is how areas 2–3 change amounts, but an
  obligation with a payment on it can never go out, so every part-paid invoice would need its payments undone
  first.
- **C. A record of its own per return.** It would have to agree with the account on credit and with the
  pro-forma on forecasts, at every write.

**When the user puts goods back into forecast**
- **A. In the same step (chosen).** The account and the pro-forma are written in one transaction, so no
  reader sees one without the other. The cost is that one write touches two records.
- **B. A separate action on the pro-forma.** One record per write, but it could be forgotten, or done twice
  for one return.

## 7. Shape

- **Sales-data port:** the return parts of all customers since the start, of one customer, and by
  reference. Each gives reference, number, date, customer, invoice (reference, number, date), pro-forma
  reference or none, and amount. Nosa stays in its adapter, and every amount goes through `inRials()`.
- **Nosa load:** one query per request, never one per customer or invoice. No `STRING_SPLIT` or `OPENJSON`.
- **Domain:** the customer account gains return decisions; the pro-forma's record gains returned forecasts.
  The split of §5.3 is a pure function.
- **Persistence:** finance's own tables, never deleted from.
- **Locks:** area 4's per-customer lock and 3b's per-invoice lock.
- **Audit:** two actions, decided and undone, on the customer's account, visible to the System Admin only.
- **Money** in `bigint` Rial; "today" from the framework clock.
- **Tests:** in-memory data only (D9). The testing endpoints gain returns. The Nosa query is checked by hand
  on staging against return 7811, which needs a start date before 2026-09-09 for that check, or the query run
  by hand.

## 8. Gherkin

The plan's Task 1 writes `acceptance-tests/specs/finance/sales-returns.feature`, with a checkpoint for the
user and Sina. It covers: a return absent from the receipts and from «وصول‌شده»; an unpaid, a part-paid and a
paid invoice; a return across two invoices; the example of §5.3, both ways; an invoice without a pro-forma;
undo and its refusals; a payment undone after the decision; the refusals of §5.2 and §5.6; the three flags; the تراز; the roles.

Sina is asked to confirm:
- the invoice's unpaid obligations come first, and only the rest becomes credit (T4);
- the returned amount goes back to forecast only if the user says so, whole or in part (T5);
- an undecided return takes its invoice's unpaid amount out of the تراز (§5.6);
- price changes are made by editing the invoice (T2).

## 9. Roadmap changes (to the big picture when this is approved)

- Row 7 narrows to returns. Price corrections leave it (T2).
- New row **7b: changes of agreement**: voiding a paid pro-forma, replacement and add-on pro-formas. Nosa's
  own link field (`pr_AdjProformaKey`) is empty on all 233 pro-formas, so Cablan would hold the link.
- The operating protocol says issued documents are never edited (BRD §3.3), but prices are corrected that
  way. Management should allow it for prices or stop it. Cablan flags the edit either way.

## 10. Calls made while writing this (open to correction)

- An invoice must be converted, or have terms, before its return is decided (§5.2).
- The dialog proposes reducing the latest instalment first (§5.3).
- A decision needs no reason; an undo does (§5.3).
- Back to forecast may be any amount up to the whole return, on a date the user gives (§5.3).
- An undecided return takes only its own invoice's unpaid amount out of the تراز (§5.6).
- Later invoices use up returned forecasts last (§5.6).
- Deciding happens on the customer's account, not on the pro-forma (§5.7).
- A return waits while a bounced cheque on its invoice is undecided (§5.2).
- A decision that gave credit is flagged if the invoice owes money again (§5.5).
- The تراز's sentence about unspent credit also mentions returns (§5.6).

## 11. Open, outside this design

- **Cash refunds.** If the company pays a customer back for a return, Cablan's credit stays until someone
  spends it. Sina should say whether this happens.
- **Returns of pre-start invoices** (T8) wait for area 9.

## 12. Left to the builder

Names of records, tables, endpoints, events and components; the reference format; the order of refusal
checks (pinned in the plan's contract); the dialog's markup within the design system.

## Scenarios

The agreed scenarios are in [the sales returns feature](../../../acceptance-tests/specs/finance/sales-returns.feature),
tagged `@planned @task-finance-sales-returns` until they pass. The tasks that build them are at the end of
[the plan](../plans/2026-12-22-finance-sales-returns.md). The technical person decided, while this task was
adopted, that a conversion undo or a terms change refused because a return is decided shows
«تعهد تسویه شده است»: `obligation-settled` is checked before `invoice-return-decided`, so the scenarios
expect that message. The new unspent-credit sentence of the تراز is pinned by a scenario of this feature,
because `sales-cash-plan.feature` belongs to another task; plan Task 1 Step 3 still updates the old sentence
there.

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/sales-returns.feature | feature | "تعیین تکلیف مرجوعی فروش" | new | - | - |

## Decided by the technical person

- The task is adopted as one task; plan Task 2 (a return is not a receipt) stays inside it.
- Refusal order stays as written: `obligation-settled` before `invoice-return-decided`, so a refused
  conversion undo or terms change shows «تعهد تسویه شده است».

## Handed over to the director

- Must be finished first: #183, #184, #185
