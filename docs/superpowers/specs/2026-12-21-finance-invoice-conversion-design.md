# Finance area 3: invoice conversion — design

- **Date:** 2026-12-21
- **Status:** Approved 2026-12-21
- **Roadmap:** `2026-12-08-finance-sales-receivables-big-picture-design.md`, §6 row 3. Where the two
  disagree, this document wins for area 3 (it narrows row 3: see C1, C2).
- **Source:** BRD v2.0 (`.tmp/BRD_Cablan_Sales_Business_V2.md`) §4.1, §5.1, §6.1, §6.2, §8, §11.
- **Builds on:** area 1 (`2026-12-20-finance-proforma-status-design.md`) and area 2
  (`2026-12-21-finance-settlement-terms-design.md`, issue #172). **Area 2 is designed but not built**;
  area 3 is built after it, on the code area 2 leaves. Where this design changes one of area 2's rules
  (§5.6), the change is made when area 3 is built.

## 1. Intent

Area 2 turns an approved pro-forma's terms into a firm prepayment and **forecasts**: money expected,
not yet owed. A forecast becomes owed when goods ship: Nosa issues a sales invoice, and the invoice's
amount, split by the agreed terms, is what the customer now owes for certain (BRD §5.1, §6.2). Area 3
lets a person **convert** each invoice of a pro-forma into firm obligations, shrinking the forecasts by
the same amount, so the تراز (area 6) never counts the same money as both forecast and firm.

Cablan calculates the conversion from the agreement; the user checks it, may adjust it within limits,
and confirms. Nothing converts by itself.

## 2. What Nosa holds (mapped 2026-12-21, dev stack, read-only)

- **The link.** An invoice reaches its pro-forma only through the goods-request slip, line by line:
  `_ProformaTranses.prtr_Key` ← `_InvPreTranses.iptr_ProformaTransKey` (request line, kind 5
  «درخواست تحویل کالای فروخته شده») ← `_InvTranses.itr_InvPreTransKey` (goods-issue line) ←
  `_SalesTranses.str_InvTransKey` (invoice line). The invoice header is `_SalesArts`, joined on
  `sart_ArtKey = str_ArtKey`; its date is `_Arts.art_Date` (`art_Key = sart_ArtKey`).
- **Used once so far.** Of 88 invoices dated from 2026-10-01, exactly one is linked: invoice 10347
  (2026-11-29, 165,920,000) → pro-forma 1405090801 (key 1228), for the whole amount. Others plainly
  fulfil a pro-forma without a link (invoice 5132, 2026-12-01, 121,176,000 = pro-forma 1405090201).
  **Decided (user, 2026-12-21): the sales team will issue through the goods-request slip, so the link
  is always in Nosa** (C1). It joins the Nosa operating protocol (big picture §6).
- **Invoice date = goods-issue date** in every invoice checked (`art_Date` = `itr_Date`), as BRD §6.2
  says. Cablan uses the invoice date.
- **The invoice number** is in `sart_Series` (`sart_Num` is null on every sales invoice); Nosa's own
  screen shows it as the number. To be confirmed by hand on staging against Nosa's printed invoice.
- **Kinds.** `sart_DocKind = 0` is a sales invoice; `1` (one row, 2026-09-20) is a return, area 7's.
  `_VoidInvoices` and `_SalesADTranses` (invoice-level additions/deductions) are empty.
- **An invoice's amount for a pro-forma** is the sum, over its lines linked to that pro-forma's lines,
  of `str_Price − str_DirectDiscount + str_DirectTax + str_DirectFare` (null as 0), the same formula
  area 0 uses for a pro-forma's final amount. An invoice may also carry lines of other pro-formas or of
  none.

The read for one pro-forma, verified on dev:

```sql
SELECT pr.pr_Key, s.sart_Key AS invoiceRef, s.sart_Series AS invoiceNumber,
       CONVERT(char(10), a.art_Date, 23) AS invoiceDate,
       SUM(ISNULL(st.str_Price,0) - ISNULL(st.str_DirectDiscount,0)
           + ISNULL(st.str_DirectTax,0) + ISNULL(st.str_DirectFare,0)) AS amountForProforma
FROM _SalesTranses st
JOIN _InvTranses it    ON it.itr_Key = st.str_InvTransKey
JOIN _InvPreTranses ip ON ip.iptr_Key = it.itr_InvPreTransKey
JOIN _ProformaTranses pt ON pt.prtr_Key = ip.iptr_ProformaTransKey
JOIN _Proformas pr     ON pr.pr_Key = pt.prtr_ProformaKey
JOIN _SalesArts s      ON s.sart_ArtKey = st.str_ArtKey
JOIN _Arts a           ON a.art_Key = s.sart_ArtKey
WHERE pr.pr_Series = 20 AND s.sart_DocKind = 0 AND a.art_Date >= @start
GROUP BY pr.pr_Key, s.sart_Key, s.sart_Series, a.art_Date
```

## 3. Goals, non-goals, anti-goals

**Goals**
- The pro-forma page lists the invoices Nosa links to it, each with its amount for this pro-forma and
  whether it is converted.
- Converting an invoice creates firm obligations by the invoice's amount and the agreed terms, with the
  prepayment share deducted (BRD §6.2), and shrinks forecasts by the same amount, in one step.
- The user may adjust the calculated amounts and dates within the limits of C4, with a reason.
- A conversion can be undone, with a reason; nothing is deleted.
- Invoices awaiting conversion, and conversions Nosa no longer agrees with, are flagged.

**Non-goals**
- **Invoices without a pro-forma** (BRD §6.1, "terms set by an authorised user"): deferred to a new
  area of their own (user, 2026-12-21, C2). Until it lands, money owed on direct sales is not in the
  تراز. Lines of a linked invoice that belong to no pro-forma are likewise not converted here.
- Linking or re-linking an invoice in Cablan: the link is Nosa's alone (C1). A wrong link is fixed in
  Nosa.
- Price-correction documents, sales returns, replacement and add-on pro-formas (area 7); receipts,
  allocation, and what undoing a conversion means for allocated money (area 4); the تراز (area 6); the
  follow-up inbox (area 8); pro-formas and invoices dated before the start date (area 9).
- Terms per line (area 2, T1). An invoice line's share is the pro-forma's terms, whole.

**Anti-goals**
- An amount counted twice: after any conversion, the forecasts it shrank are smaller by exactly what
  became firm, up to what was forecast (C5).
- A firm obligation from a real invoice disappearing without a recorded, reasoned undo.
- Storing Nosa's invoice amount, date or number (D4). Cablan stores its own records: which invoice
  (its reference) was converted for which pro-forma, the obligations it created and the forecasts it
  shrank. The invoice itself is read live.
- A conversion made by a read, a job or a sync (D5, ADR 0005).

## 4. Decisions

| # | Decision |
|---|---|
| C1 | **The link is Nosa's** (user, 2026-12-21). An invoice belongs to a pro-forma when Nosa links any of its lines to that pro-forma's lines through the goods-request slip. Cablan neither creates nor edits links. |
| C2 | **Invoices without a pro-forma are out of area 3** (user, 2026-12-21): a new roadmap area. |
| C3 | **Conversion is a person's action**, per invoice and pro-forma. An invoice linked to several pro-formas is converted separately in each, for that pro-forma's lines only (BRD §6.1: each line's share follows its pro-forma's terms). |
| C4 | **Adjustment** (user, 2026-12-21; BRD §6.2 left the limits open): the user may change the amounts and the due dates of the proposed firm obligations, as long as they still add up exactly to the invoice's part after the prepayment share. Any amount or date differing from the proposal needs a reason. The prepayment share itself is not adjustable. |
| C5 | **Forecasts shrink by what became firm**, up to what is forecast: the user picks which of the pro-forma's active forecasts shrink and by how much; none goes below zero; the total shrink is fixed (§5.3). |
| C6 | **Void and step back are refused while any invoice is converted** (my proposal, user did not object, 2026-12-21). Undo the conversions first. Close stays allowed (BRD §4.1: a partly invoiced pro-forma is closed, not voided). |
| C7 | **Roles**: the System Admin, the sales manager and the sales accountant may each convert and undo, as in areas 1–2. Sina confirms in the Gherkin. |
| C8 | **No System Admin exception** (the rule for every new feature; none was asked for). |

## 5. The rules in detail

### 5.1 When an invoice can be converted

All of: the pro-forma is **approved** (area 1); its terms are **complete** (area 2, T4) against
today's final amount; area 2's «مغایرت مبلغ با تعهدات» is **not** raised (my call: if Nosa's final
amount changed after the obligations were derived, re-saving the terms comes first, so a conversion
never splits by a final amount the other obligations weren't derived from; it also keeps `Pp − U`
from going negative); the invoice is linked to it in Nosa today, dated on or after the start date, and
not already converted for this pro-forma; its amount for this pro-forma is > 0. Otherwise the convert
action is refused with a Persian 400 naming the reason (and the button is not offered).

A closed pro-forma's late invoice: reopen first (area 1), then convert.

### 5.2 The proposal

Terms resolve against the final amount **F** (area 2, §5.1). Let **Pp** be the sum of the prepayment
terms, and the other terms ("installments") **A₁…Aₖ** with total **Ai = F − Pp**. Let **U** be the
prepayment share already used by this pro-forma's active conversions, and **I** the invoice's amount
for this pro-forma.

1. **Prepayment share** `s = min(⌊I × Pp / F⌋, Pp − U)`. It is deducted from the invoice even if the
   prepayment is unpaid; the prepayment obligation itself stays as it is (BRD §6.2). Once `U = Pp`,
   later invoices carry no prepayment share and are spread entirely over the installments.
2. **To become firm:** `f = I − s`.
3. **Split by the installment ratio:** one firm obligation per installment term,
   `fⱼ = ⌊f × Aⱼ / Ai⌋`, the rounding remainder added to the last installment so the total is exactly
   `f` (the same rounding rule as area 2). An `fⱼ` of 0 creates nothing.
   - If the terms have **no installment** (all prepayment, `Ai = 0`), the whole `f` is one firm
     obligation dated the invoice date, with the last prepayment term's methods (my call; rare).
4. **Due date per installment term:** fixed date → that date; N days after approval → approval
   date + N; N days after a delivery, or after the invoice of a delivery → **invoice date + N** (the
   invoice date is the real goods-issue date, BRD §6.2). Methods: the term's.
5. **Forecast shrink (proposal):** each installment term's active forecast shrinks by its `fⱼ`, down to
   zero at most. What a term's forecast can't absorb shrinks the other active forecasts, in term order,
   until the fixed total of §5.3 is reached; only what no forecast can absorb is surplus (my call, so
   the proposal always meets its own total and is one exact, testable answer).

The BRD's example, in Rial: F = 100,000,000; prepayment 30,000,000; two installments of 35,000,000
"30 and 60 days after invoice". Invoice of 20,000,000 → s = 6,000,000, f = 14,000,000 → two firm
obligations of 7,000,000 at invoice date + 30 and + 60; each forecast 35,000,000 → 28,000,000. Once
the 30,000,000 share is used, a further 20,000,000 invoice → two firm obligations of 10,000,000.

### 5.3 What the user may change, and what is fixed

| Part | Fixed or adjustable |
|---|---|
| Prepayment share `s` | Fixed. |
| Firm obligations | Amounts (each > 0) and due dates adjustable; their total must equal `f` exactly. Methods follow the term. The user does not add or remove rows (my call: one row per installment term keeps each firm obligation tied to a term). |
| Forecast shrink | The user chooses which of the pro-forma's **active forecasts** shrink and by how much. The total shrink is fixed at `min(f, total active forecasts)`; no forecast goes below 0. Whatever of `f` finds no forecast to shrink is the conversion's **surplus**: firm anyway (BRD §6.2), recorded with the conversion. |
| Date of a shrunk forecast's remainder | Kept by default; may be moved. |
| Reason | Required if any firm amount or date, or any remainder date, differs from the proposal, or the shrink is distributed differently from the proposal (BRD §6.2, §8). Optional otherwise. |

Refusals (400, Persian, inside the open dialog): totals that don't match, a forecast shrunk below 0, a
due date before the pro-forma's date, a missing reason.

### 5.4 Recording it

Obligations are changed the way area 2 changes them, "out and re-derived", so every old amount and date
stays in the history:

- Each firm obligation is a new active obligation of kind firm, tied to its term **and** to the
  conversion (invoice reference).
- Each shrunk forecast goes out («تبدیل به قطعی — فاکتور 10347») and, if anything remains, an active
  forecast with the remainder comes back (same term, kept or moved date).
- The conversion record holds: the invoice reference, the amount `I` and share `s` it was made with,
  its surplus, the obligations it created and the shrinks it made, the reason, who and when. `I` here is
  Cablan's own record of what the user converted, kept to detect a change in Nosa (§5.5) — not a copy
  shown as the invoice's amount, which is always read live.

**Undo** (with a reason, only while approved): its firm obligations go out («برگشت تبدیل»); each
forecast it shrank comes back larger by what it shrank (its current active row out, a new row with the
sum, current date kept). A forecast shrunk to zero has no active row: it comes back with the date of the
row the conversion took out (still in the history), re-dated as area 2 would if it depends on a delivery
whose date changed since (my call); its prepayment share returns to the pool; the conversion is marked undone and
stays visible. The invoice can then be converted again. (When area 4 brings allocations, area 4 decides
what undo does to an allocated firm obligation.)

### 5.5 Flags and the page

New flags, computed at read time:

| Flag | When | Shown for |
|---|---|---|
| Invoice to convert («فاکتور تبدیل‌نشده») | Nosa links an invoice to it that has no active conversion here | any status (an awaiting, void or closed pro-forma with an invoice needs a decision too) |
| Invoice mismatch («مغایرت فاکتور») | an active conversion whose invoice Nosa no longer links to this pro-forma, no longer holds, or now gives a different amount for it than `I` | any status |

The fix for a mismatch is a person's: undo, then convert again if the invoice is still linked.

(The BRD example's pro-forma, after a first invoice of 20,000,000.)

```
  فاکتورها
  شماره   تاریخ        مبلغ برای این پیش‌فاکتور   مبلغ کل فاکتور   وضعیت
  10347   1405/09/08    20,000,000 ریال           20,000,000     تبدیل‌شده      [برگشت تبدیل]
  10412   1405/10/02    48,000,000 ریال           60,500,000     تبدیل‌نشده    [تبدیل به تعهد قطعی]
```

```
  تبدیل فاکتور 10412 به تعهد قطعی                         مبلغ برای این پیش‌فاکتور: 48,000,000
  سهم پیش‌پرداخت (کسر می‌شود):  14,400,000   (مانده سهم پیش‌پرداخت پیش از این فاکتور: 24,000,000)
  تعهد قطعی (مجموع باید 33,600,000 باشد)
    قسط ۱   16,800,000   سررسید 1405/11/01   چک
    قسط ۲   16,800,000   سررسید 1405/12/01   چک
  کاهش پیش‌بینی (مجموع: 33,600,000)
    قسط ۱   28,000,000 → 11,200,000   تاریخ 1405/11/05
    قسط ۲   28,000,000 → 11,200,000   تاریخ 1405/12/05
  دلیل (در صورت تغییر پیشنهاد) [..............]                 [انصراف] [تبدیل]
```

- The obligations table (area 2) shows each firm obligation's invoice number; out rows show what took
  them out. These labels are built from the live read: an invoice Nosa no longer holds shows by its
  reference, marked «در نوسا یافت نشد» (D4: the number is not stored on finance's records).
- **Audit entries** snapshot the invoice number and amounts as they stood at the convert or undo,
  following area 1's precedent (its events carry the pro-forma number as it stood at the move): an audit
  row is history held by `audit-logging`, not a finance record.
- The list gains the two flags.
- The history (area 1) lists conversions and undos with their reasons.
- Persian copy, RTL, Jalali dates, amounts in Rial, per root `CLAUDE.md` and `cablan-design-system`.

### 5.6 Interaction with areas 1 and 2 (changes to area 2's rules)

| Happens | With active conversions |
|---|---|
| Void, step back (area 1) | Refused (C6): «این پیش‌فاکتور فاکتور تبدیل‌شده دارد؛ ابتدا تبدیل‌ها را برگردانید.» |
| Close | Active forecasts go out (area 2); firm obligations, from the prepayment and from invoices, stay. |
| Reopen closed → approved | **Changed from area 2:** the forecasts the close took out come back as they were (amount and date), instead of being re-derived from the terms. With no conversions the two agree; with conversions only this keeps the shrinks. |
| Terms changed while approved | Refused while any conversion is active (my call; changing the agreement after invoicing is area 7's): «شرایط تسویه پیش‌فاکتوری که فاکتور تبدیل‌شده دارد تغییر نمی‌کند؛ ابتدا تبدیل‌ها را برگردانید.» |
| Delivery date changed | As area 2, with one change: **a re-dated forecast keeps its current amount** (it may have been shrunk). Firm obligations from invoices are dated by the invoice and never move. |
| Area 2's flag «مغایرت مبلغ با تعهدات» | **Changed:** it compares the final amount with the active obligations' total **minus the active conversions' surplus**, so an invoice larger than its forecasts doesn't raise it. (Each conversion keeps the total at F + its surplus; undo reverses it.) |

### 5.7 Concurrency

As in areas 1–2: every write carries the version of the pro-forma's record the user saw; if it changed,
409 and the page re-reads. Convert also carries the invoice amount the proposal was made from; if Nosa
now answers another, 409 (the proposal is stale) and the dialog re-reads.

## 6. Approaches considered (where conversions live)

- **A. Inside the pro-forma's agreement aggregate (chosen, user 2026-12-21).** A conversion creates firm
  obligations, shrinks forecasts and uses prepayment share, all invariants of one pro-forma ("never
  counted twice", "forecast never negative", "share used ≤ Pp"). One aggregate, one transaction, as
  area 2 chose for approval. Cost: the aggregate grows again.
- **B. A conversion aggregate per (invoice, pro-forma)**, telling the pro-forma to shrink forecasts by an
  event. Between the two commits the same money is both firm and forecast. Rejected: breaks the main
  anti-goal.
- **C. Obligations split into their own aggregate now.** Every status move and terms change acts on
  obligations, so each would save two aggregates at once: the coupling area 2 avoided. Reconsider in
  area 4 if allocations make the aggregate too heavy.

## 7. Shape (constraints; names are the builder's)

- **Sales-data port.** New reads in finance's language, never one query per pro-forma (ADR 0012):
  "the invoices linked to any series-20 pro-forma, dated from the start date" (for the list's flags)
  and "the invoices linked to this pro-forma" (for the page), each giving: invoice reference, number,
  date, customer, the pro-forma reference, the amount for that pro-forma, and the invoice's total. Nosa
  adapter: the SQL of §2 (plus the total), verified by hand on staging. The in-memory source and the
  testing seeding endpoint gain invoices linked to seeded pro-formas, with per-pro-forma amounts.
- **Domain.** The agreement aggregate (area 2's) gains conversions; the proposal calculation of §5.2 is
  a pure domain function, unit-tested on the BRD's example and the edge cases (share exhausted, surplus,
  no installments, rounding). The changes of §5.6 to area 1's moves and area 2's rules.
- **Commands.** Convert (invoice reference, firm obligations as adjusted, shrinks, remainder dates,
  reason, version, invoice amount seen); undo (conversion, reason, version). A query (or the page's
  read) returns the proposal for an invoice.
- **Audit.** Domain events for convert and undo carry the reason and land in the audit log (ADR 0007),
  `recordType: 'Proforma'`, Persian renderings with the invoice number and amounts; hidden from the
  Factory Manager, as finance is.
- **Money** exact integers (`bigint`), Rial. **"Today"** from the framework clock.
- **Frontend `features/finance`:** the «فاکتورها» section and the conversion dialog on the pro-forma
  page; the two flag chips on the list; invoice numbers on firm obligations; refusals inside the open
  dialog.
- **Tests:** in-memory sales data only (D9). The Nosa reads are checked by hand on staging.

## 8. Gherkin

The plan's first task writes `acceptance-tests/specs/finance/invoice-conversion.feature` (Persian),
with a checkpoint for the user and Sina before anything is built. It covers: the invoices section; the
proposal on the BRD example; the share exhausted; a surplus invoice; an invoice of two pro-formas;
adjusting amounts and dates (reason required, totals enforced); choosing which forecasts shrink; undo;
the refusals of §5.1 and §5.6; the two flags; the three roles. Sina is asked to confirm in particular:
the formula of §5.2 (especially invoice date + N for delivery-based terms), C6, refusing terms changes
after conversion, and that a closed pro-forma's late invoice needs a reopen.

## 9. Roadmap changes (to the big picture when this is approved)

- Row 3 narrows to Nosa-linked invoices; "fixing a wrong link" becomes the mismatch flag and undo.
- A new row, **invoices without a pro-forma**: terms or "all due on the invoice date" set by an
  authorised user, firm obligations from them. Depends on 3. Area 6's first cut then lacks direct sales.
- Operating protocol: every invoice of a pro-forma is issued through the goods-request slip.

## 10. Open, outside this design

- The final amount vs Nosa's printed total (big picture §9) applies to invoices too: the same formula.
- Whether `sart_Series` is the number the office knows the invoice by (staging check).
- Area 4: what undo does to a firm obligation with an allocation.

## 11. Left to the builder

Names of the records, tables, endpoints, events and components; where the section sits on the page; the
dialog's markup within the design system; whether the proposal comes from its own endpoint or the
pro-forma read; the reason's length cap (500 as before).

## 12. Adoption (2026-12-21)

Adopted through Cablan Director; the stakeholder agreed to the card. The scenarios are in
[invoice-conversion.feature](../../../acceptance-tests/specs/finance/invoice-conversion.feature), the
build tasks for them at the end of the [plan](../plans/2026-12-21-finance-invoice-conversion.md). They
replace the Gherkin that §8 and the plan's Task 1 would have written; Task 1's HTTP contract is still
to be pinned.

Settled in the adoption chat (proposed by the director, confirmed by the technical person, then on the
card the stakeholder agreed to):

- **Moves offered while an invoice is converted.** Following area 1's contract ("a move not allowed
  has no button"), void and step back are not offered on the page while any conversion is active; only
  «مختومه کردن» is. The API still refuses them with C6's message (problem detail «پیش‌فاکتور دارای
  فاکتور تبدیل‌شده»).
- **Undo on a closed pro-forma** is not offered and is refused («پیش‌فاکتور تأییدشده نیست»): reopen
  first, consistent with "undo only while approved" (§5.4).
- **Delivery-based installments split by ratio** (§5.2, the point §8 asked Sina to confirm): an invoice
  is spread over every installment term by ratio, even when the terms depend on different deliveries,
  each due on invoice date + N. The stakeholder agreed to this on the card (scenario «قسط‌های وابسته به
  تحویل‌های مختلف هم به نسبت قطعی می شوند …»).
- **No existing scenario changes.** §5.6's changes to areas 1–2 give the same results as today when no
  conversion exists (reopen, delivery-date change, «مغایرت مبلغ با تعهدات»), checked against
  `settlement-terms.feature` and `proforma-status.feature`; the new behaviour is covered in the new file.
- **Persian refusal names** used in the Gherkin, for the contract to map to problem types: «جمع تعهد
  قطعی با مبلغ قابل تبدیل برابر نیست», «مبلغ تعهد قطعی صفر», «سررسید قبل از تاریخ پیش‌فاکتور», «جمع
  کاهش پیش‌بینی با مبلغ قابل تبدیل برابر نیست», «پیش‌بینی کمتر از صفر», «پیش‌فاکتور تأییدشده نیست»,
  «شرایط تسویه ناقص», «مغایرت مبلغ با تعهدات», «فاکتور قبلاً تبدیل شده», «پیش‌فاکتور دارای فاکتور
  تبدیل‌شده», «تغییر شرایط تسویه پیش‌فاکتور دارای فاکتور تبدیل‌شده», «تغییر توسط کاربر دیگر» (409,
  version), «تغییر مبلغ فاکتور در نوسا» (409, invoice amount seen), «لزوم ذکر دلیل», «عدم دسترسی».
- **Out-of-calculation label** for a shrunk forecast: «خارج از محاسبه — تبدیل به قطعی، فاکتور 10347»;
  for an undone firm obligation: «خارج از محاسبه — برگشت تبدیل». History rows: «تبدیل فاکتور 10347»,
  «برگشت تبدیل فاکتور 10347».

## Scenarios

The agreed scenarios are in
[invoice-conversion.feature](../../../acceptance-tests/specs/finance/invoice-conversion.feature),
tagged `@planned @task-finance-invoice-conversion`; the tasks that build them are at the end of the
[plan](../plans/2026-12-21-finance-invoice-conversion.md).

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/invoice-conversion.feature | feature | "تبدیل فاکتورهای فروش پیش‌فاکتور به تعهد قطعی" | new | - | - |

## Handed over to the director

- Must be finished first: #172
