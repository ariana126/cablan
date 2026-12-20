# Finance area 1: pro-forma status — design

- **Date:** 2026-12-20
- **Status:** Approved 2026-12-20
- **Roadmap:** `2026-12-08-finance-sales-receivables-big-picture-design.md`, §6 row 1. Where the two
  disagree, this document wins for area 1.
- **Source:** BRD v2.0 (`.tmp/BRD_Cablan_Sales_Business_V2.md`) §3.2, §4.1, §4.2, §8, §9.1.
- **Builds on:** area 0 (finance shell): ADR 0012, `backend/src/modules/finance/CLAUDE.md`,
  `acceptance-tests/specs/finance/viewing-proformas.feature`.

## 1. Intent

A series-20 pro-forma in Nosa is an offer, not a sale (BRD §3.2, §4). Only one the customer has
accepted may become money the company counts on — area 2's obligations and the تراز are built on
that. Area 1 lets the sales team record each pro-forma's **commercial status** in Cablan, and shows
them which pro-formas need attention (near or past expiry, incomplete, unknown customer).

Customers accept by telling the sales team (by phone is fine, BRD §4.1); a person records it in
Cablan. Nothing about a pro-forma's status is read from Nosa or written to it.

## 2. Goals, non-goals, anti-goals

**Goals**
- Every in-scope pro-forma has a status: awaiting, approved, void or closed.
- The approval date is recorded, because area 2 counts deadlines from it.
- Every status move is traceable: who, when, which move, the reason where one is required — visible
  on the pro-forma itself, and in the audit log.
- The list and the pro-forma page flag what needs follow-up.

**Non-goals (later areas)**
- Anything that depends on obligations, invoices or receipts: settlement terms (area 2); "a
  partly invoiced pro-forma must be closed, not voided" and what stepping back does to obligations
  and allocations (areas 3, 7); replacement and add-on pro-formas (area 7); the single follow-up
  inbox (area 8).
- Nosa's line items on the pro-forma page (area 2 reads them when it needs them).
- Settling the final-amount question (§8).

**Anti-goals**
- Storing any Nosa amount, date or name in Postgres (D4). The status record holds Nosa's reference
  only.
- A sync or scheduler that creates records for pro-formas nobody acted on (D5, ADR 0005).
- Voiding anything automatically (BRD §4.2: expiry never voids).
- Deleting a status record or a move. History is never deleted (D7, BRD §8).

## 3. Decisions (taken in the brainstorm, 2026-12-20)

| # | Decision |
|---|---|
| S1 | **Statuses and moves.** A pro-forma with no record is **awaiting** («در انتظار تأیید»). Moves: awaiting → approved (approve); awaiting → void; approved → awaiting (step back); approved → void; approved → closed; void or closed → reopen, back to the status it had before. Reason required for every move except approve (BRD §4.1, §8). |
| S2 | **Approval date: today by default, the user may pick an earlier day** (option B). Never after today, never before the pro-forma's own date. (BRD §4.1 makes entering it not required; it is optional, defaulting to the recording day.) |
| S3 | **Roles.** The System Admin (CEO), the sales manager and the sales accountant may each make every move. Every other role sees no finance at all (area 0). BRD §9.1 leaves the matrix to the team; Sina confirms it in the Gherkin. |
| S4 | **Amounts in Rial**, as Nosa stores them, labelled «ریال». |
| S5 | **A pro-forma page.** Clicking a pro-forma in the list opens its page: header facts from Nosa, status, the moves allowed now, flags, and its history. The list gains a status column, flag chips and a status filter. |
| S6 | **Approach A** (§4): one record per acted-on pro-forma, holding its current state and its own list of moves. |
| S7 | **No System Admin exception** — the rule for every new feature; none was asked for. |
| S8 | **Finance entries in the audit log are hidden from the Factory Manager.** The System Admin sees them; the audit-log view (list and filters) leaves finance's record types out for every other role that reads it. Keeps area 0's rule that only the CEO and the two sales roles reach finance. |
| S9 | **An expired pro-forma can't be approved** (BRD §4.2: validity is extended by a new pro-forma in Nosa). The refusal says so. A missing validity date or detail code does not block approval. |

## 4. Approaches considered

All three read pro-formas live from Nosa; an untouched pro-forma is awaiting with nothing stored.

- **A. A record per pro-forma with its own history (chosen).** First move creates it, keyed by
  Nosa's reference: current status, approval date, the status before a void/close, and its moves
  (who, when, move, reason). Each move also writes an audit entry. Mirrors the daily BOM's
  `editHistory`. The list reads Nosa once and the records once, and matches by reference. Area 2
  hangs settlement terms on the same record.
- **B. A log of moves only**, status = the last move. Less to write now, but every read and every
  rule re-derives the state, and area 2 still needs a per-pro-forma record. Rejected.
- **Dropped:** showing history from the audit log (readable only by System Admin and Factory
  Manager; it serves another purpose); creating a record per Nosa pro-forma on read (the
  sync/copy D4 and D5 rule out).

## 5. The rules in detail

### 5.1 Moves

| From | Move | To | Requires |
|---|---|---|---|
| awaiting (no record, or record) | approve | approved | approval date (S2), not after the validity date (S9) |
| awaiting | void | void | reason |
| approved | step back | awaiting | reason |
| approved | void | void | reason |
| approved | close | closed | reason |
| void | reopen | the status before the void | reason |
| closed | reopen | approved | reason |

- Any other move is refused (an approve on an approved one, a close on an awaiting one, …).
- **Missing details never block a move** (said in the brainstorm): a pro-forma with no validity
  date or no detail code may be approved like any other; its flag stays until fixed in Nosa (BRD
  §4.1: approval may come before the details are complete; incomplete cases are followed up).
- **Expired refuses approval** (S9): approving is refused when the approval date is after
  `validUntil`; the dialog says to issue a new pro-forma with a new validity date in Nosa. It goes
  by the approval date, not today (my call): a customer who said yes while the pro-forma was valid,
  recorded a few days late with the earlier date (S2), is still approved. Void, close, step back and
  reopen stay open on an expired one (reopening a closed pro-forma to approved keeps its earlier
  approval, my call; only a fresh approve checks expiry).
- A move is refused unless the pro-forma is currently in the sales data (series 20, dated on or
  after the start date). One can't approve what finance can't see.
- Step back clears the approval date; approving again takes a new one. That is also how a wrong
  approval date gets fixed: step back with a reason, approve again (my call — no separate edit move).
- Reopening a void that was voided from approved returns it to approved **with its earlier approval
  date**; from awaiting, to awaiting.
- A reason is free text, required and not blank (trimmed). A length cap is the builder's.
- **Concurrent moves** (my call): a move carries the status the user saw; if the record moved
  meanwhile, it is refused with 409 and the page reloads, so nobody overwrites a move they never
  saw.

### 5.2 Flags

Computed at read time, never stored. "Today" is the server's date in Tehran.

| Flag | When | Shown for |
|---|---|---|
| Expires soon («نزدیک به پایان اعتبار») | `validUntil − 3 ≤ today ≤ validUntil` | awaiting, approved |
| Expired («منقضی») | `today > validUntil` (the validity date's own day is still valid) | awaiting, approved |
| Incomplete — no validity date («اطلاعات ناقص: تاریخ اعتبار ثبت نشده») | `validUntil` empty | every status |
| No detail code («مشتری بدون کد تفصیلی») | `customer` null | every status |

The two expiry flags apply only to open pro-formas (my call: nobody follows up a void or closed
one). The page says how each is fixed where the fix is in Nosa: a new pro-forma with a validity
date (BRD §3.2), extending validity by a new pro-forma (§4.2).

**To verify during the build:** whether Nosa also has a shared «متفرقه» customer account (a detail
code that is not one customer's). BRD §3.2 wants miscellaneous customers flagged too. Area 1 flags
`customer: null`; if such an account exists, it joins the flag by its code. Check against the dev
stack, which reads the real Nosa (one light query).

### 5.3 What the list and page show

```
پیش‌فاکتورها                                    [باز ▾]  (filter: باز / همه / در انتظار تأیید / تأییدشده / باطل / مختومه)
شماره       تاریخ       اعتبار تا    مشتری             کد تفصیلی  مبلغ نهایی (ریال)  وضعیت           هشدار
1405091401  1405/09/14  ثبت نشده    بازرگانی آرین سیم  02/1/001   168,520,000        در انتظار تأیید  [اطلاعات ناقص]
1405090801  1405/09/08  1405/09/20  الکتریک پارس      02/1/002   165,920,000        تأییدشده        [نزدیک به پایان اعتبار]

پیش‌فاکتور 1405091401 · بازرگانی آرین سیم · 168,520,000 ریال
  تاریخ 1405/09/14 · اعتبار تا: ثبت نشده · کد تفصیلی 02/1/001
  وضعیت: در انتظار تأیید                         [تأیید]  [ابطال]
  ⚠ اطلاعات ناقص: تاریخ اعتبار ثبت نشده — پیش‌فاکتور جدید با تاریخ اعتبار در نوسا صادر شود
  سابقه:  who · when · move · reason · (approval date)
```

- List: same scope and order as today (series 20, from the start date, newest first), plus status
  and flag columns. **Default filter «باز»** (awaiting + approved), my call; «همه» shows all. Paging
  as today.
- Page: the moves allowed now, each a dialog (approve asks for the date; the others ask for a
  reason). History newest first; for an approval it shows the approval date entered.
- A pro-forma URL for something not in the sales data is the not-found page.
- Persian copy, RTL, Jalali dates in the UI, per root `CLAUDE.md` and `cablan-design-system`.

### 5.4 A record whose pro-forma left the sales data

Nosa can change under us (an edit in place, a deleted document, a series or date changed; D5 drops
detecting it). A status record whose reference no longer comes back is **kept and not shown** in
area 1; nothing is lost. Area 8 lists it as a computed mismatch. (My call.)

## 6. Shape (constraints; names are the builder's)

- **Backend, `finance` module.** A new aggregate (working name `ProformaStatus`) keyed by the Nosa
  reference, with its moves as a child collection, in finance's own Postgres tables (a Prisma
  migration). Commands for each move; domain events per move carrying the reason and (approve) the
  approval date, so each lands in the audit log (ADR 0007: the change and its audit entry commit
  together). Queries: the list (Nosa read + one read of all records, matched by reference) and one
  pro-forma (its summary + record + history). The sales-data port gains a way to read **one**
  pro-forma by reference (one light query; still bounded by series 20 and the start date), or the
  handler filters the list — the builder's call, preferring one query per request.
- **"Today"** comes from the framework clock, which the test stack can already set
  (`testing/clock`), so the expiry flags and the approval-date bounds are testable.
- **Audit log** (D7: finance's moves land in the existing audit log). `audit-logging` subscribes to
  the new events, which means extending its dependency-cruiser carve-out to `finance`'s
  `domain/events/*.ts`, and each event needs its Persian rendering in the audit-log view (see
  `backend/src/modules/audit-logging/CLAUDE.md`). **The entry's subject** (my call): the Nosa
  reference as the record id, and the pro-forma's number and customer name **as they stood at the
  move** as the subject. Finance's entries are hidden from the Factory Manager (S8): the audit-log
  read filters finance's record types by role. An audit row is history held by `audit-logging`, a snapshot like every
  other subject there; finance's own records still hold the reference only (D4).
- **Records-in-use rule:** nothing references a status record in area 1, so no `DependentsProbe`
  yet. Area 2's terms will reference it and must register one then.
- **Frontend `features/finance`:** status column, flag chips and filter on the list; a new routed
  pro-forma page with the move dialogs; refusals shown inside the open dialog.
- **No new Nosa reads beyond the one-pro-forma read**; validity date and detail code are already
  read. The Nosa adapter's change is verified by hand on staging, as in area 0.
- **Tests:** in-memory sales data only (D9). The existing `POST /testing/finance/proformas`
  seeding covers the pro-formas; the clock endpoint covers "today".

## 7. Gherkin

The plan's first task writes the Gherkin (as area 0's plan did), with a checkpoint for the user and
Sina; the build waits for it. Status, flags and the pro-forma page go in a new feature file beside
`viewing-proformas.feature`; whether that file's exact-table scenario grows the new columns is the
plan's call.

Next step after this design: the area's Gherkin (its PRD, D10), in
`acceptance-tests/specs/finance/`, written from §5 and settled with Sina before `/develop-feature`.
It covers the moves and their refusals, the approval-date bounds, the reasons, the history, each
flag, the default filter, and the roles. Sina is asked to confirm in particular: S3 (all three roles
may do everything), the expiry window (validity's own day still valid), and that the expiry flags
stop once void or closed.

## 8. Open, outside this design

- **Final amount vs Nosa's printed total.** Nosa's printed total is the truth. The user is checking
  with the sales team whether addition/deduction lines (`prtr_TransKind <> 0`) change it; if they
  do, the adapter's sum must include them. Independent of the status work.
- **Pro-forma 1405061721's date** (big picture §9) — still to ask the sales accountant.
- **No real series-20 pro-forma has a validity date** — every one will show «اطلاعات ناقص» from day
  one until the operating protocol (BRD §3.3) is followed.

## 9. Left to the builder

Names of the aggregate, tables, endpoints, events and components; the reason's length cap; how the
one-pro-forma read is done; the dialog and chip markup within the design system; where the history
sits on the page.

## Scenarios

This design was adopted as task `finance-proforma-status`; its plan is
[the area 1 plan](../plans/2026-12-20-finance-proforma-status.md). The stakeholder agreed to the
scenarios below on the task card. They take the place of the Gherkin that §7 and the plan's Task 1
left to be written: they are already written, as `@planned @task-finance-proforma-status`, in
[proforma-status.feature](../../../acceptance-tests/specs/finance/proforma-status.feature) and, for
the audit-log rule (S8), at the end of
[viewing-audit-log.feature](../../../acceptance-tests/specs/audit-logging/viewing-audit-log.feature).
The confirmations §7 asked for (all three roles may make every move, validity's own day still valid,
expiry flags only while open) are part of what was agreed.

Calls made while writing the scenarios, within this design:

- `viewing-proformas.feature` is left unchanged: its exact-table scenario keeps its columns, and its
  counts still hold under the «باز» default filter because nothing in it is acted on. Status and
  flags are asserted in the new feature only.
- Refusals are named by kind («پیغام خطای … نشان داده شود»), not by their Persian copy, which stays
  the builder's to pin in the contract.
- The audit entry's details show the status before and after, the approval date for an approval and
  the reason for every other move; its record type reads «پیش‌فاکتور».
- The concurrent-move scenario and the "not in the sales data" scenario stand for the 409 and the
  not-found refusals of §5.1.

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/proforma-status.feature | feature | "وضعیت تجاری پیش‌فاکتورها" | new | - | - |
| acceptance-tests/specs/audit-logging/viewing-audit-log.feature | rule | "تغییر وضعیت پیش‌فاکتورها در گزارش رویدادها ثبت می شود و فقط مدیر سیستم آن را می بیند" | new | - | - |
