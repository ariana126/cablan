# Finance area 5: cheques — design

- **Date:** 2026-12-22
- **Status:** Approach and behaviour approved in the brainstorm, 2026-12-22. §5.1's voucher split was
  added afterwards from a Nosa check and is marked as my call.
- **Roadmap:** `2026-12-08-finance-sales-receivables-big-picture-design.md`, §6 row 5. Where the two
  disagree, this document wins for area 5.
- **Source:** BRD v2.0 (`.tmp/BRD_Cablan_Sales_Business_V2.md`) §7.2, §8.
- **Builds on:** area 4 (`2026-12-21-finance-receipts-credit-design.md`, issue #175), which is built.
- **Plan:** `../plans/2026-12-22-finance-cheques.md`

## 1. Intent

A cheque settles its obligation on the day it is received (BRD §7.2), which area 4 already does. But a
cheque can bounce weeks later, and Cablan would go on showing the obligation as settled and the money
as coming. Area 5 reads what happened to each received cheque, tells the user when one bounced, and
lets a person decide what that means for the obligations it paid. Nothing is undone automatically.

The purpose is that the تراز (area 6) never counts on money from a dead cheque, and that no bounced
cheque goes unnoticed.

## 2. What Nosa holds (mapped 2026-12-22, read-only, documents from 2026-10-01)

**Every move of a cheque is structured.** A move is a `_Transes` line carrying the cheque
(`tr_CFCDocKey`), a debit when the cheque enters an account and a credit when it leaves:

| Account | Name | Meaning | `tr_CFCDocRel` |
|---|---|---|---|
| `1/103/02/02` | اسناد دریافتنی تجاری نزد صندوق | in hand | 2 |
| `1/103/02/03` | اسناد در جریان وصول | sent to the bank | 2 |
| `1/103/02/05` | اسناد دریافتنی نزد کارپرداز | sent with the errand-runner to be cashed | 2 |
| `1/103/02/04` | اسناد برگشتی نزد صندوق | bounced | 2 |
| `1/101/01/01` | موجودی بانک | cashed | 1 |

**Most cheques are passed on** («واگذاری چک …»): 466 of the 612 received left the hand and have no
later move on the same record. If such a cheque bounces, Nosa enters it again as a **new `_CFCDocs` record**
whose first move is into the bounced account. All 42 such records since the start date match an earlier
record by customer, cheque number and amount. No two cheques first entered in hand share those three.

**After a bounce**, the cheque is either handed back to the customer (it leaves the bounced account, and
usually the same amount is debited to the customer's ledger), or sent out again and cashed. Of the 56
cheques with a bounce since the start date, 11 were cashed later.

**The query pinned in the plan was run on Nosa.** For the 612 cheques received since the start date it
gives: 452 passed on, 116 + 6 cashed, 12 in collection, 1 in hand, and 25 that bounced at least once
(1 bounced, 20 handed back, 4 cashed later).

**Area 4 reads cheques too widely.** It takes a cheque on *any* debit line of the voucher, so a cheque
sent to the bank, or bounced, on a day its customer also paid counts as received that day. By
(voucher, customer), over 274 groups:

| | Groups |
|---|---|
| No cheque | 191 |
| Cheques match the lines | 38 |
| Cash lines wrongly shown as «مغایرت چک» | 23 |
| Would match if only cheques entering the hand counted | 8 |
| Still differ | 14 |

In 13 of those last 14 the customer gave cheques and other money on the same day, and exactly one set of
lines adds up to the cheques. In the other one, two different sets do.

**Not in Nosa in a usable form:**
- the bank: `cfcd_BankName` is empty on every received cheque;
- a cheque handed back **without** bouncing («عودت چک»): it leaves the hand exactly like a passed-on one,
  and only the description says otherwise (12 since the start date).

## 3. Goals, non-goals, anti-goals

**Goals**
- Every received cheque shows its state now.
- A bounced cheque that paid something is flagged on the customer list, the customer's account and the
  pro-forma, until a person decides or the cheque is cashed.
- The user decides, with a reason: back to unpaid, or awaiting collection.
- Area 4's receipts are right: a cheque is a receipt only in the voucher where it was received.

**Non-goals**
- The تراز (area 6). §5.6 states what area 6 must do with a bounced cheque.
- The cheque list by due date and the follow-up inbox (area 8).
- Matching a replacement payment to the cheque it replaces: it is an ordinary receipt, allocated as today.
- Cheques the company issues; postponed or exchanged cheques; push or SMS notification.
- Cheques received before the start date (area 9).

**Anti-goals**
- An allocation undone by a read, a job or a sync (BRD §7.2; D5).
- A bounce that finance can see but does not show.
- Storing a cheque's number, amount, dates or state. Cablan stores only the decision and opaque references
  (D4).
- Guessing anything from a description.

## 4. Decisions

| # | Decision |
|---|---|
| Q1 | **Two choices after a bounce** (user, 2026-12-22): «برگشت به پرداخت‌نشده» and «در انتظار وصول», each with a reason. |
| Q2 | **Until someone decides, the obligation stays settled** (BRD §7.2) and the cheque is flagged. The تراز leaves its money out from the bounce on, decided or not (approved). |
| Q3 | **Back to unpaid is one step**: every active allocation and credit move of the cheque is undone together, or none is. If credit it brought was already spent, the step is refused until that spend is undone. |
| Q4 | **The flag clears by itself once the cheque is cashed.** |
| Q5 | **A bounced cheque can't be used**: no new allocation or credit move, and what is left of it isn't unallocated money. |
| Q6 | **Awaiting collection belongs to one bounce** (my call). If the cheque is sent out and bounces again, the user must decide again. |
| Q7 | **Area 4's cheque reading is fixed first** (approved), with the voucher split of §5.1 (my call). |
| Q8 | **Roles** as area 4: the System Admin, the sales manager and the sales accountant. |
| Q9 | **No System Admin exception** (none was asked for). |

## 5. The rules

### 5.1 Which cheques a voucher received (changes area 4 §5.1)

A cheque is received in the voucher where it **enters the hand** (`1/103/02/02`), and in no other. Per
voucher and customer, with those cheques only:

1. No cheque: every line is a cash receipt.
2. **Exactly one set of the lines** adds up to the cheques' total: the cheques replace that set, and the
   lines left over are cash receipts. The set may be all the lines, which is area 4's rule.
3. No set, or more than one: every line stays, marked «مغایرت چک», as today.

Only amounts are compared. A group of more than 12 lines is only tried whole, so the search stays small.

A cheque behind a «مغایرت چک» line is not shown separately, so its bounce can't be shown either. That is
one group in the data so far. The fix is in Nosa's voucher.

**Already recorded allocations.** An allocation made to a line that is now replaced by its cheques shows
«مغایرت دریافت» (area 4 §5.6): undo it and allocate the cheque. This can only affect staging, since
production has finance off.

### 5.2 A cheque's state

The moves of the cheque's record, plus those of any later record of the same customer, number and amount
whose first move is into the bounced account, in order of date and then of entry. The last move decides:

| Last move | State | Label |
|---|---|---|
| into the hand | `in-hand` | نزد صندوق |
| out of the hand | `passed-on` | واگذارشده |
| to the bank or the errand-runner | `in-collection` | در جریان وصول |
| into the bank account | `cashed` | وصول‌شده |
| out of collection, with no later move | `cashed` | وصول‌شده |
| into the bounced account | `bounced` | برگشتی |
| out of the bounced account | `handed-back` | عودت به مشتری |

The fifth row is my reading of 6 errand-runner cheques whose money was paid in somewhere other than the
bank account. It is checked by hand on staging.

**The bounce in force** is the latest move into the bounced account, unless the state is `cashed`. So a
bounced cheque that is sent out again still counts as bounced until the money arrives.

### 5.3 What needs a decision

For a cheque with a bounce in force:

| Its allocations and credit moves | Decision recorded for this bounce | Shown |
|---|---|---|
| none active | – | the state only; nothing to decide |
| some active | none | flag «چک برگشتی» |
| some active | awaiting collection | flag «چک برگشتی در انتظار وصول» |

The flags appear on the receipt, on the customer's account (list and page), and on each pro-forma with an
obligation the cheque is allocated to. Credit is pooled, so a pro-forma paid from **credit** that came
from a bounced cheque is not flagged; the customer's account is.

### 5.4 Actions

| Action | Effect | Refused when |
|---|---|---|
| **برگشت به پرداخت‌نشده** | Undoes every active allocation and credit move of the cheque, in one write with one reason. The obligations owe that money again. | not bounced; nothing active from it; no reason; its credit moves exceed the credit balance now («این اعتبار خرج شده است؛ ابتدا مصرف آن را برگردانید.») |
| **در انتظار وصول** | Records the decision for this bounce. Nothing is undone. | not bounced; nothing active from it; already awaiting for this bounce; no reason |

- Awaiting can still be changed to back to unpaid at any time.
- Both carry the account's version and take area 4's per-customer lock.
- Area 4's undo of a single allocation still works on a bounced cheque.
- Allocating a bounced cheque, or moving it to credit, is refused: «این چک برگشت خورده است و تا وصول
  نشود قابل استفاده نیست.»
- Once the cheque is cashed it is an ordinary receipt again. If it had gone back to unpaid, its whole
  amount is unallocated and can be allocated again.

### 5.5 The page

```
  دریافت‌ها
  تاریخ       نوع  شماره چک  سررسید چک   وضعیت چک        مبلغ         تخصیص‌یافته  هشدار
  1405/09/26  چک   594227    1405/09/28  برگشتی 1405/10/02  8,000,000  8,000,000   چک برگشتی
                                          [برگشت به پرداخت‌نشده] [در انتظار وصول]
  1405/09/26  چک   594228    1405/12/02  واگذارشده       7,000,000    0           -
```

- A new column «وضعیت چک»: the state, with the bounce's date for `bounced` and `handed-back`; «-» for
  anything that isn't a split cheque.
- The history and the audit log show both decisions with their reasons.
- Persian, RTL, Jalali dates, amounts in Rial, per root `CLAUDE.md` and `cablan-design-system`.

### 5.6 What area 6 must do

A cheque sits in the plan at its own due date, as a cheque, not as cash (BRD §7.2). While a bounce is in
force its amount is in no source, whatever was decided, and it is listed as awaiting a decision when it is.
Once cashed it counts again. A replacement payment counts as its own receipt.

## 6. Approaches considered

**Where the decision lives**
- **A. In the customer's account (chosen).** Going back to unpaid undoes allocations and credit moves, which
  the account already owns and guards with one version and one lock.
- **B. A cheque record of its own.** Every decision would write two records that must agree. Rejected.

**Where the state comes from**
- **A. Read from Nosa's moves every time (chosen).** It matches D4 and needs no job.
- **B. Store bounces as they are noticed.** It would give a real notification, but needs a sync, which D5
  rules out. Rejected.

## 7. Shape

- **Sales-data port:** a split cheque gains its standing (state, bounce date, an opaque bounce reference).
  Account codes and record matching stay inside the Nosa adapter; the rule of §5.2 is a pure domain
  function.
- **Domain:** the customer account gains the two actions and the awaiting decisions.
- **Persistence:** one new table for awaiting decisions, holding opaque references. Never deleted.
- **Reads:** one more Nosa query per receipts read, never one per cheque or per customer.
- **Tests:** in-memory data only (D9). The Nosa queries are checked by hand on staging.

## 8. Gherkin

The plan's Task 1 writes `acceptance-tests/specs/finance/cheques.feature`, with a checkpoint for the user
and Sina. It covers: each state; a cheque and cash in one voucher; a cheque moved on a day its customer
paid; a passed-on cheque that comes back; the flag in its three places; both decisions; the spent-credit
refusal; a second bounce; the flag clearing when cashed; a bounced cheque refused for use; the three roles.

Sina is asked to confirm: Q2 (the obligation stays settled until decided), Q6, and that a passed-on cheque
which bounces should be handled like any other.

## 9. Open, outside this design

- **Cheques handed back without bouncing** read «واگذارشده», and what they paid stays settled. If Sina says
  this matters, the office needs a way to mark it in Nosa.
- **The «بانک» column** of area 4 stays empty, because Nosa has no bank names. Removing it is a separate
  change.
- **Bounces of cheques received before the start date** are not seen. Many of the bounces since 2026-10-01
  are of such cheques, so area 9 must decide how they enter.

## Scenarios

Agreed with the stakeholder on 2026-12-22 (Sina's confirmation of the three points in §8 was reported
by the stakeholder in the chat). The scenarios are in
[cheques.feature](../../../acceptance-tests/specs/finance/cheques.feature), tagged
`@planned @task-finance-cheques`; the [plan](../plans/2026-12-22-finance-cheques.md) builds them.
They fill the plan's Task 1, Step 1, and the stakeholder's agreement, with Sina's confirmation, is
the checkpoint of Task 1, Step 3; only the roadmap update of Task 1, Step 2 is left.

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/cheques.feature | feature | "پیگیری چک‌های دریافتی و تصمیم درباره چک برگشتی" | new | - | - |

Notes for whoever builds them:

- **Cheque moves** are written as one quoted list, «گردش چک "594227" در نوسا "واگذاری 1405/09/28،
  برگشت 1405/10/02" باشد»: each item is a move and its Jalali date, in order, mapped to the seeding
  `moves` of the pinned contract: «واگذاری» `passed-on`, «ارسال به بانک» `collection`, «وصول» `bank`,
  «برگشت» `bounced`, «عودت به مشتری» `handed-back`; «-» means none (in hand). «پس از آن گردش …»
  appends further moves to the same cheque after an earlier decision was recorded.
- **«وضعیت چک»** reads the new column: the state label, plus the bounce date in force for
  `bounced` and `handed-back` (so a handed-back cheque reads «عودت به مشتری 1405/10/02», the date
  of its bounce).
- **The fixed background** gives cheque 594227 a due date of 1405/09/28, before today 1405/10/10, so
  a bounce on 1405/10/02 is realistic; it is a different background from `receipts-and-credit.feature`,
  hence a feature file of its own.
- **«پیغام خطای چک برگشتی»** is the problem `cheque-bounced`; «لزوم ذکر دلیل», «اعتبار خرج شده است»
  and «عدم دسترسی» are the existing refusals. The attempts to allocate or move a bounced cheque go
  through the API, since the page offers no button for them.
- **The voucher split** example covers §5.1 rule 2 only; the SQL restriction to cheques entering the
  hand is checked by hand on staging (Task 9), as no test reaches Nosa (D9).
- Pending definitions for every new step are in
  `acceptance-tests/step-definitions/finance/finance-cheques.planned.steps.ts`; all other steps reuse
  `receipts-and-credit.steps.ts`, `proforma-status.steps.ts` and `common.steps.ts`.
