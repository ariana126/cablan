# Finance area 4: receipts, allocation and customer credit — plan

Design: `docs/superpowers/specs/2026-12-21-finance-receipts-credit-design.md` (approved 2026-12-21).
Built through `/develop-feature`, **after area 3 has landed** (and area 2, #172, before it), on their
real code. Each project goes to its own agent. Open a board issue for area 4 and reference it in every
commit. Area 4b (goods settlement, deposits with no known customer) is not in this plan.

## Global constraints
- Nothing from Nosa is stored but receipt references (D4). Money is `bigint` Rial, rounded from Nosa as
  area 0 rounds. Reasons are trimmed, 1–500 characters. Every write carries the account's version; a
  stale one is a 409 «تغییر توسط کاربر دیگر».
- Only firm obligations are settled (R5). Methods are shown, never enforced (R11). Opening credit is
  the System Admin's alone (R8). No System Admin exception (R10).
- No test reaches Nosa (D9). Persian, RTL, Jalali, `cablan-design-system`.

## Task 0 — Docs (done with this plan)
- Design marked approved. Big picture §6: row 4 narrowed, and a new row **4b** (goods settlement and
  deposits with no known customer), depending on 4. §9 "Next" updated.

## Task 1 — Gherkin and pinned contract (me; you and Sina approve)
- Write `acceptance-tests/specs/finance/receipts-and-credit.feature` (Persian, `@planned`), covering
  everything in design §8. Use the design's example customer shape (a deposit, a cheque line split into
  cheques, a mismatched voucher).
- Pin the HTTP contract here:
  - the customer list and the customer page reads, and the settled/still-owed fields added to the
    pro-forma read;
  - the receipt reference format (opaque) and how a receipt shows its kind;
  - `POST` allocate, move to credit, spend credit, the undos, set aside / bring back, and opening
    credit;
  - the 400/409 problem types, with their Persian wording (§5.3, §5.6, §5.7) and their check order;
  - audit change lines;
  - the accessible names of the list, the page, the tables and each dialog.
- Checkpoint: Sina confirms R5, R8, the cheque split of §5.1 and §5.7. Nothing is built before this.

## Task 2 — QA automates the scenarios (qa-engineer, parallel with Task 3)
- Seed customers' receipts and cheques (including one voucher whose lines and cheques differ),
  pro-formas, terms, approvals and conversions through the API and the testing endpoint. Set "today"
  through `testing/clock`. Allocating, credit, set-asides and the pages go through the UI.

## Task 3 — Backend domain and application (backend-engineer; checkpoint)
- **The customer-account aggregate**, keyed by detail code: set-asides, allocations, moves to credit,
  credit spends, opening credit, each undoable with history.
  - Unit-test the §5.2 amounts as pure functions.
  - Unit-test the §5.3 refusals: over-allocation, over-settling an obligation, a negative balance,
    moving back beyond the balance, setting aside a used receipt, lowering opening credit below what
    is spent, a missing reason, a settlement on a pro-forma settled from another account.
- **Area 1–3 changes (§5.7):** step back, void, a terms change and undoing a conversion are refused
  while an obligation they would take out has an active settlement. Close and delivery re-dating stay
  allowed. The agreement reads settled amounts through a port.
- **The per-customer lock (§5.8)**, taken by every settling write and every write that takes
  obligations out. The integration test: two racing writes, and one always sees the other.
- **Commands and queries:** the §5.3 actions, the customer list (totals and the four flags), the
  customer page, and the pro-forma read with settled and still-owed amounts and the customer-mismatch
  flag.

## Task 4 — Backend infrastructure (backend-engineer)
- A Prisma migration for the account tables, then the repository with its conditional write (area 1's
  pattern), controllers, exception mapping and `make generate-swagger`.
- **Sales-data port:** receipts of all customers since the start date, and of one customer.
  - The Nosa adapter reads the credit lines on `1/103/01/01` and does the cheque grouping of design §2
    and §5.1 (`_CFCDocs`, `cfcd_Type = 0`, same voucher and customer, totals equal → one receipt per
    cheque, else the lines with the mismatch marker). It returns the voucher number, description, and
    the cheque's number, bank and due date.
  - The in-memory source and the seeding endpoint gain receipts and cheques.
- Audit events carry amounts, descriptions and pro-forma numbers as they stood, rendered in Persian,
  `recordType: 'CustomerAccount'`, still hidden from the Factory Manager.

## Task 5 — Frontend (frontend-engineer, after `make sync-api-contract`)
- The «حساب‌های مشتریان» list (in the «مالی» menu) and the «حساب مشتری» page, as design §5.4: the
  receipts table, credit, firm obligations still owed, and history.
- The dialogs:
  - allocate (obligations with their agreed methods, a running total);
  - move to credit;
  - spend credit;
  - undo with a reason;
  - set aside / bring back;
  - opening credit (System Admin only).
- On the pro-forma page, «تسویه‌شده» / «باقی‌مانده» and what settles each firm obligation. The flag
  chips; «در نوسا یافت نشد». Refusals show inside the open dialog.

## Task 6 — Guardrails, review, docs, commit (me)
- `make fix-violations`, then the wip-branch CI run (scoped if `make acceptance-scope` allows), then a
  review step.
- Update the finance CLAUDE.md files, and big picture §9 (area 4 done).

## Task 7 — By hand on staging (me + you)
- Run the receipt reads against the real Nosa:
  - check that voucher 10978 splits into four cheques;
  - check that voucher 11130 shows «مغایرت چک»;
  - compare a customer's receipts with Nosa's ledger screen for that customer.
- Ask the sales accountant how goods settlements and unknown deposits are recorded (for 4b).

## Review focus
- A receipt's amount lowered in Nosa below what is already allocated: it must flag, never go negative
  or block the page.
- Two people allocating the same receipt, or allocating while someone voids the pro-forma: the
  per-customer lock and the version must refuse one of them.
- Moving credit back after part of it was spent elsewhere: limited to the balance, never negative.
- A customer with hundreds of receipts (pro-forma-less customers such as «آقای پناهنده», 127 lines
  since 2026-10-01): one query, a page that still reads well.
- A pro-forma moved to another customer in Nosa after settlement: «مغایرت مشتری», and new settlements
  refused.

## Building the agreed scenarios

The scenarios were agreed on the adoption card and are already written, so Task 1's Gherkin is done:
`acceptance-tests/specs/finance/receipts-and-credit.feature`, tagged `@planned
@task-finance-receipts-credit` on its feature line, with pending steps in
`acceptance-tests/step-definitions/finance/finance-receipts-credit.planned.steps.ts`. Task 1 still
pins the HTTP contract; the refusal names the scenarios use are listed in the spec's "Scenarios"
section. Sina's checkpoint is already passed (confirmed by the technical person). Nothing is
replaced or removed in another feature file.

- **S1 — Contract from the scenarios (Task 1).** Map every refusal the feature shows to its problem
  type, status and Persian text, in the check order. Add the receipt and customer-account entries to
  the shared refusal map rather than defining «پیغام خطای …» steps one by one, and keep «لزوم ذکر
  دلیل», «تغییر توسط کاربر دیگر» and «عدم دسترسی» on their existing definitions.
- **S2 — Real step definitions (Task 2, qa-engineer).** Replace every pending definition in
  `finance-receipts-credit.planned.steps.ts` with real ones in a
  `finance/receipts-and-credit.steps.ts` (Cucumber expressions with `{actor}`, `{actorName}`,
  `{string}` and `{int}` instead of one definition per example row), backed by screenplay tasks and
  questions under `screenplay/finance/`. Seed receipts and cheques through the testing endpoint
  (including the mismatched voucher 540 and the Nosa changes of the «مغایرت دریافت» outline), and
  set "today" and "now" through `testing/clock`. Allocating, moving to credit, spending, undoing,
  setting aside and the pages go through the UI; preconditions go through the API. Then delete the
  `.planned.steps.ts` file.
- **S3 — Area 1–3 steps reused here.** The background and the §5.7 scenarios reuse area 2's and
  area 3's steps (delivery schedule, terms, invoices, conversion, the refusals tried on a pro-forma).
  They must be real (areas 2 and 3 built) before this feature can run; if area 3's planned steps are
  still pending, build them with area 3, not here.
- **S4 — Untag.** Once every scenario passes on the wip-branch CI run (Task 6), remove
  `@planned @task-finance-receipts-credit` from the feature line of `receipts-and-credit.feature`.

Must be finished first: #174
