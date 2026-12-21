# Approved pro-formas get no validity warning — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Flag «نزدیک به پایان اعتبار» (`expires-soon`) and «منقضی» (`expired`) only on pro-formas awaiting approval, never on approved, void or closed ones.

**Architecture:** One predicate changes in the finance domain's pure flag function (`proformaFlags`). The list and the one-pro-forma queries, and through them the frontend, follow without changes. Then the agreed acceptance scenario replaces area 1's old one.

**Tech Stack:** NestJS backend (TypeScript, Jest), Cucumber/Serenity-JS acceptance suite.

**Spec:** `docs/superpowers/specs/2026-12-21-approved-proforma-no-validity-warning-design.md`

**Must be finished first:** #172 (`finance-settlement-terms`, finance area 2). Don't start until it is merged to `main`: the new scenario expects its «شرایط تسویه ناقص» flag, and #172 changes the same flag code. Rebase onto `main` after it lands.

## Global Constraints

- Expiry flags only while the status is `awaiting`. Every other flag is unchanged, in the same order: expiry first, then `no-validity-date`, `no-detail-code`, then #172's flags.
- The approval rule doesn't change: an approval dated after `validUntil` stays 409 `proforma-expired`. Don't touch `proforma-status.aggregate.ts` or `ProformaExpired`.
- No API shape, OpenAPI, migration or frontend change. The flag enum keeps `expires-soon` and `expired`.
- Follow the root `CLAUDE.md` workflow and definition of done (`make run-guardrails`, or a scoped CI run that covers `make acceptance-scope`'s floor), and `backend/CLAUDE.md` for tests.

## Review Focus

- An approved pro-forma on its validity date's own day and the days before it: no `expires-soon` (Task 1 test).
- A closed pro-forma reopened to approved after its validity date: no `expired`. It is approved, so it is covered by Task 1's approved cases. The acceptance row for closed covers the closed side.
- An awaiting pro-forma past its date: still `expired`, and approving it is still refused (existing tests `flags an expired open pro-forma` and `409 proforma-expired …` must stay green, unchanged).
- An approved pro-forma with no validity date still gets `no-validity-date` (existing test `flags a missing validity date and a missing detail code, whatever the status` stays green).
- The list and the page agree, since both read `proformaFlags` (Task 2's acceptance run over the page; the list scenarios of area 1 and area 2 stay green).

---

### Task 1: Expiry flags only while awaiting

**Files:**
- Modify: `backend/src/modules/finance/domain/value/proforma-flags.ts`
- Test: `backend/src/modules/finance/domain/value/proforma-flags.spec.ts`
- Modify: `backend/src/modules/finance/CLAUDE.md` (the **Flags** bullet)

**Interfaces:**
- Consumes: `proformaFlags(proforma: ProformaSummary, status: ProformaStatusName, today: CalendarDate, …)`, or whatever extra arguments #172 added. Keep its signature as #172 left it.
- Produces: the same function. Only the result changes for `approved`.

- [ ] **Step 1: Write the failing tests** in `proforma-flags.spec.ts` (same `TODAY = 2026-12-20` and helpers):
  - Change `flags expired the day after the validity date` to use `'awaiting'` (`validUntil('2026-12-19')` → `['expired']`).
  - Add `it.each(['2026-12-19', '2026-12-20', '2026-12-23'])('flags no expiry on an approved pro-forma valid until %s', …)` expecting `[]` with status `'approved'`. Add the settlement-terms inputs #172 requires, chosen so that no settlement-terms flag shows (complete terms matching the amount).
  - Rename the `void`/`closed` case to `flags no expiry on a %s pro-forma` over `['approved', 'void', 'closed']`, or keep it and rely on the case above. Either way, approved is pinned.
  - Leave `does not flag expires-soon four days ahead` meaningful by switching it to `'awaiting'`.
- [ ] **Step 2: Run them and see the approved cases fail**
  Run (inside the backend container, `make sh`): `npx jest src/modules/finance/domain/value/proforma-flags.spec.ts`
  Expected: FAIL. The approved cases receive `['expired']` / `['expires-soon']`.
- [ ] **Step 3: Implement.** In `proformaFlags`, compute the expiry flags only when `status === 'awaiting'`, replacing the `open` (awaiting-or-approved) condition. Update the function's doc comment to "only while awaiting approval". If #172 moved this logic, change it where it now lives, with the same meaning.
- [ ] **Step 4: Run the finance unit tests**
  Run: `npx jest src/modules/finance`
  Expected: PASS. If a list or HTTP test asserted `expired`/`expires-soon` on an **approved** pro-forma (none did before #172), change its expectation to the agreed rule. Tests on awaiting pro-formas stay as they are.
- [ ] **Step 5: Update `backend/src/modules/finance/CLAUDE.md`.** In the **Flags** bullet, change "only while awaiting or approved" to "only while awaiting (an approved pro-forma doesn't expire: validity is only the customer's time to accept)".
- [ ] **Step 6: Check the contract is untouched**
  Run: `make generate-swagger && make sync-api-contract && git status --short`
  Expected: no change under `backend/docs/` or `frontend/api/`.
- [ ] **Step 7: Commit**
  ```bash
  git add backend/src/modules/finance/domain/value/proforma-flags.ts backend/src/modules/finance/domain/value/proforma-flags.spec.ts backend/src/modules/finance/CLAUDE.md
  git commit -m "feat(finance): validity flags only while a pro-forma awaits approval"
  ```

### Task 2: The agreed scenario replaces area 1's

**Files:**
- Modify: `acceptance-tests/specs/finance/proforma-status.feature`

**Interfaces:**
- Consumes: Task 1's behaviour, and #172's «شرایط تسویه ناقص» flag. Every step of the new outline is already defined: `step-definitions/finance/proforma-status.steps.ts` (the preconditions and «هشدارهای آن … باشد»), `maintenance-management/common.steps.ts` («امروز … باشد»), `step-definitions/common.steps.ts` (login). There is no `.planned.steps.ts` file for this task: write no new step definitions.

- [ ] **Step 1: Remove the replaced scenario.** In rule «پیش‌فاکتورهای نیازمند پیگیری با هشدار مشخص می شوند», delete the whole outline «هشدار پایان اعتبار فقط برای پیش‌فاکتور باز است», with its examples, whatever rows #172 left in it.
- [ ] **Step 2: Untag the new one.** Remove the line `@planned @task-approved-proforma-no-validity-warning` above «هشدار پایان اعتبار فقط برای پیش‌فاکتور در انتظار تأیید است». Change nothing else in the file.
- [ ] **Step 3: Check the steps resolve**
  Run: `make acceptance-tests/check-steps`
  Expected: exit 0 (no undefined or ambiguous step).
- [ ] **Step 4: Run the finance acceptance scenarios**
  Run: `make up`, then the finance area through the acceptance runner (`make run-acceptance-tests`, or the scoped CI run with area `finance`)
  Expected: the new outline's four rows pass: approved on 1405/09/18 and on 1405/09/21 → «شرایط تسویه ناقص»; void and closed on 1405/09/21 → «-». Every other finance scenario stays green, including «هشدار پایان اعتبار پیش‌فاکتور باز» (awaiting: «-», «نزدیک به پایان اعتبار», «منقضی») and area 2's flag outline.
- [ ] **Step 5: Commit**
  ```bash
  git add acceptance-tests/specs/finance/proforma-status.feature
  git commit -m "test(finance): validity warnings only for pro-formas awaiting approval"
  ```

### Task 3: Done

- [ ] **Step 1:** `make fix-violations`, then `make run-guardrails` (or a scoped CI run on the wip branch whose `areas` cover `make acceptance-scope`'s floor, listing floor, added areas and the run link in the `feat` commit body, as the root `CLAUDE.md` asks).
  Expected: all green.
- [ ] **Step 2:** Confirm by hand: `grep -n "@task-approved-proforma-no-validity-warning" -r acceptance-tests/` prints nothing. `grep -n "هشدار پایان اعتبار فقط برای پیش‌فاکتور باز است" acceptance-tests/specs/finance/proforma-status.feature` prints nothing.
