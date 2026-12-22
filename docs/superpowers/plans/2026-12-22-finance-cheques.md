# Finance area 5 (cheques) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. In this repo, `/develop-feature` and the three project agents do the work (root `CLAUDE.md`).

**Goal:** Show what became of every received cheque, flag the ones that bounced, and let a person put the obligations they paid back to unpaid or wait for collection.

**Architecture:** The sales-data port gives each split cheque a *standing* (state and bounce in force), worked out by a pure domain function from its moves in Nosa. The customer account (area 4's aggregate) gains two actions and stores the "awaiting collection" decisions. Flags are computed when read.

**Tech Stack:** NestJS, CQRS, Prisma, Postgres, `mssql`; Angular Material; Cucumber + Serenity/JS.

**Spec:** `docs/superpowers/specs/2026-12-22-finance-cheques-design.md`

## Global Constraints

- Nothing from Nosa is stored but opaque references: no cheque number, amount, date or state (D4).
- No test reaches Nosa (D9). Nosa's tables and account codes appear only in `infrastructure/nosa/`.
- Nothing is undone by a read, a job or a sync.
- Money is `bigint` Rial. Reasons are trimmed, 1–500 characters.
- Every write carries `expectedVersion` (409 `customer-account-changed`) and goes through `writeOnAccount`, which takes the per-customer lock.
- Roles: `FINANCE_ROLES`. No System Admin exception.
- Persian, RTL, Jalali, `cablan-design-system`.
- Each agent works only in its own project and reads that project's `CLAUDE.md` first.
- Open a board issue for area 5 and name it in every commit.
- Heavy checks run in CI only on this machine (`CLAUDE.local.md`).

Paths below are relative to `backend/src/modules/finance/` in Tasks 2–6, unless they start with a project name.

**Run one backend spec** (from `backend/`): `docker compose run --rm --no-deps app npx jest <path>`
**Run one frontend spec** (from `frontend/`): `docker compose run --rm app npx ng test --watch=false --include=<path>`

## Review Focus

- **Two moves on the same day** (out of the hand and to the bank are entered together): order by entry, or the state is wrong. Test in Task 3.
- **A cheque that bounces, is sent out, and bounces again** after "awaiting": it must ask again. Tests in Tasks 3 and 4.
- **A bounced cheque whose credit was partly spent:** back to unpaid must change nothing at all, not undo half. Test in Task 4.
- **A bounced cheque's leftover amount** must not appear as unallocated money on the list or page. Test in Task 5.
- **A customer paying cash on the day an old cheque goes to the bank:** one cash receipt, no flag. The rule is in the SQL, which no test reaches: Task 2 Step 5, checked by hand in Task 9.

## Pinned contract

Extends area 4's (`2026-12-21-finance-receipts-credit.md`); everything there stands unless changed here.

**Cheque state** (`ChequeState`): `in-hand` «نزد صندوق» | `passed-on` «واگذارشده» | `in-collection` «در جریان وصول» | `cashed` «وصول‌شده» | `bounced` «برگشتی» | `handed-back` «عودت به مشتری».

**`ReceiptView`** changes:
- `cheque` gains `state: ChequeState` and `bouncedOn: string | null` (the bounce in force).
- New: `canReturnToUnpaid: boolean` (this customer's receipt in Nosa, bounce in force, something active from it); `canAwaitCollection: boolean` (the same, and not yet awaiting for this bounce).
- `canAllocate` and `canMoveToCredit` are false, and `unallocated` is 0, while a bounce is in force.

**Flags**, appended last and in this order to the receipt's, the account's and the pro-forma's: `bounced-cheque` «چک برگشتی», `bounced-cheque-awaiting` «چک برگشتی در انتظار وصول». One cheque raises one of the two; an account or pro-forma may carry both. The pro-forma's cover active **allocations** only, at any status.

**Writes** — `POST`, 204, body `{ detailCode, expectedVersion, receiptReference, reason? }`:

| Route | Checks, in order |
|---|---|
| `/finance/customer-account/cheque-returns` | A, B, C, E, F, N, `credit-already-spent` |
| `/finance/customer-account/cheque-waits` | A, B, C, E, F, `cheque-already-awaiting`, N |

A, B, C, D, Z and N are area 4's. New problems, all 400:
- E `cheque-not-bounced` «این دریافت چک برگشتی نیست.»
- F `bounced-cheque-unused` «از این چک تخصیص یا انتقال به اعتباری فعال نیست.»
- `cheque-already-awaiting` «این چک پیش‌تر در انتظار وصول ثبت شده است.»
- `cheque-bounced` «این چک برگشت خورده است و تا وصول نشود قابل استفاده نیست.», checked in `allocations` and `credit-moves` right after D.
- `credit-already-spent` is area 4's, raised when the cheque's active credit moves together exceed the balance.

**History** (`AccountEntryView.action`): `return-cheque` «برگشت چک به پرداخت‌نشده: <label>», followed in the same version by area 4's `undo-allocation` / `undo-credit-move` entry for each settlement undone, all with the same reason; `await-cheque` «در انتظار وصول: <label>». `amount` is null on both new actions.

**Audit log**, `recordType: 'CustomerAccount'`, one entry per write: `ChequeReturnedToUnpaid` «برگشت چک به پرداخت‌نشده» (lines `receipt`, `allocations`, `amount` = credit moved back when there is any, `reason`); `ChequeAwaitingCollection` «در انتظار وصول چک» (lines `receipt`, `reason`).

**UI:** a column «وضعیت چک» after «سررسید چک»: the label, plus the Jalali bounce date for `bounced` and `handed-back`; «-» without a split cheque. Buttons «برگشت <label> به پرداخت‌نشده» and «در انتظار وصول <label>», each opening a dialog of the same name with the textarea «دلیل» and «ثبت» / «انصراف».

**Seeding:** a cheque in `POST /testing/finance/receipts` gains `moves?: [{ to: 'collection' | 'bank' | 'bounced' | 'passed-on' | 'handed-back', date: string }]`, in order. Absent or `[]` means in hand. Its reference stays `chq-<voucher>-<number>`; the nth bounce's reference is `<cheque reference>-b<n>`.

---

### Task 1: Gherkin (orchestrator; checkpoint)

**Files:**
- Create: `acceptance-tests/specs/finance/cheques.feature`
- Modify: `docs/superpowers/specs/2026-12-08-finance-sales-receivables-big-picture-design.md` (§6 row 5 narrowed to the spec; §9 "Next")

- [ ] **Step 1:** Write the feature in Persian, tagged `@planned @task-finance-cheques`, with the background and step wording of `receipts-and-credit.feature`. Rules, one or more examples each:
  1. The state of a cheque: an outline over the six states.
  2. A voucher with one cheque of 8,000,000 and cash of 5,000,000 shows both, without «مغایرت چک».
  3. A bounced cheque allocated to the prepayment shows «چک برگشتی» on the list, the account and the pro-forma, and the prepayment's settled amount is unchanged.
  4. Back to unpaid: allocations and credit moves are undone and the obligation owes again; refused without a reason; refused, changing nothing, when the credit was spent.
  5. Awaiting collection: the flag changes and the settled amount stays; a second bounce brings «چک برگشتی» back.
  6. A cheque cashed after its bounce has no flag and can be allocated.
  7. Allocating a bounced cheque, or moving it to credit, is refused; its amount is not in «دریافت تخصیص‌نیافته».
  8. The three finance roles may do both; the other roles may not.
- [ ] **Step 2:** Update the roadmap's two places.
- [ ] **Step 3:** Checkpoint: the user and Sina approve the feature, and Sina confirms the three points in spec §8. Nothing below starts before this.

### Task 2: A cheque is a receipt only where it was received (backend-engineer)

Ships alone: it fixes area 4 on staging.

**Files:**
- Modify: `infrastructure/receipt-grouping.ts`, `infrastructure/nosa/receipts.sql.ts`
- Test: `infrastructure/receipt-grouping.spec.ts`

**Interfaces:**
- Produces: `groupReceipts(lines, cheques)`, signature unchanged. `cheques` now holds only cheques entering the hand in that voucher.

- [ ] **Step 1: Write the failing tests** in `describe('groupReceipts (design §5.1)')`:

```ts
it('splits the one set of lines that adds up to the cheques and keeps the rest as cash', () => {
  const receipts = groupReceipts(
    [line('1', '520', 5_000_000n), line('2', '520', 8_000_000n)],
    [cheque('7', '520', 8_000_000n)],
  );
  expect(receipts.map((r) => [r.reference, r.kind, r.chequeMismatch])).toEqual([
    ['ln-1', 'cash', false],
    ['chq-7', 'cheque', false],
  ]);
});

it('keeps every line, mismatched, when two sets add up to the cheques', () => {
  const receipts = groupReceipts(
    [line('1', '520', 100n), line('2', '520', 50n), line('3', '520', 50n)],
    [cheque('7', '520', 100n)],
  );
  expect(receipts.map((r) => [r.reference, r.chequeMismatch])).toEqual([
    ['ln-1', true],
    ['ln-2', true],
    ['ln-3', true],
  ]);
});

it('tries a group of more than 12 lines only whole', () => {
  const lines = Array.from({ length: 13 }, (_, i) => line(`${i}`, '520', BigInt(2 ** i)));
  const receipts = groupReceipts(lines, [cheque('7', '520', 1n)]);
  expect(receipts).toHaveLength(13);
  expect(receipts.every((r) => r.chequeMismatch)).toBe(true);
});
```

- [ ] **Step 2:** Run `src/modules/finance/infrastructure/receipt-grouping.spec.ts`. Expected: the first test fails; the existing tests pass.
- [ ] **Step 3: Implement.** Try the whole group first. Otherwise, up to 12 lines, enumerate the subsets and accept only if exactly one adds up. The cheques take the place of the set's first line. `lineInVoucher` numbers the lines that remain, `null` when only one does.
- [ ] **Step 4:** Run it again. Expected: all pass.
- [ ] **Step 5: Restrict the SQL.** In `CHEQUES`, and in the cheque half of `holdingAsked`, join `dbo._Accs` on the cheque line's `tr_AccKey` with `acc_Code = N'1/103/02/02'`, and in `holdingAsked` also require `tr_Deb > 0`. Correct the file's header comment, and note that `cfcd_BankName` is empty on every received cheque.
- [ ] **Step 6:** Run `make backend/lint` and `make backend/run-unit-tests`. Expected: green.
- [ ] **Step 7:** Commit: `fix(finance): count a cheque as a receipt only in the voucher it was received in`.

### Task 3: The cheque's standing (backend-engineer)

**Files:**
- Create: `domain/value/cheque-standing.ts`, `domain/value/cheque-standing.spec.ts`
- Modify: `domain/value/receipt.ts`, `infrastructure/receipt-grouping.ts`, `infrastructure/testing/in-memory-sales-documents.ts`, `infrastructure/testing/dto/seed-receipts.dto.ts`, `infrastructure/testing/finance-testing.controller.ts`, `application/support/account-fixtures.ts`, `infrastructure/nosa/receipts.sql.ts`, `infrastructure/nosa/nosa-sales-documents.ts`
- Test: also `infrastructure/receipt-grouping.spec.ts` (its `cheque()` helper gains a standing), `infrastructure/testing/in-memory-sales-documents.spec.ts`

**Interfaces:**
- Produces:

```ts
export const CHEQUE_STATES = ['in-hand', 'passed-on', 'in-collection', 'cashed', 'bounced', 'handed-back'] as const;
export type ChequeState = (typeof CHEQUE_STATES)[number];
export interface ChequeMove {
  readonly place: 'hand' | 'collection' | 'bounced' | 'bank';
  readonly entering: boolean;
  readonly date: CalendarDate;
  readonly order: number;      // order of entry; breaks ties within a date
  readonly reference: string;  // opaque
}
export interface ChequeBounce { readonly reference: string; readonly on: CalendarDate }
export interface ChequeStanding { readonly state: ChequeState; readonly bounce: ChequeBounce | null }
export function chequeStanding(moves: readonly ChequeMove[]): ChequeStanding;
```

- The domain's `ReceiptCheque` (in `receipt.ts`) and the grouping's `ReceiptCheque` both gain `standing: ChequeStanding`; `groupReceipts` copies it.

- [ ] **Step 1: Write the failing tests** for `chequeStanding`, with a helper `move(place, entering, day, order)` whose reference is `mv-<order>`:

```ts
it.each([
  ['in-hand', [['hand', true]]],
  ['passed-on', [['hand', true], ['hand', false]]],
  ['in-collection', [['hand', true], ['hand', false], ['collection', true]]],
  ['cashed', [['hand', true], ['hand', false], ['collection', true], ['collection', false], ['bank', true]]],
  ['cashed', [['hand', true], ['hand', false], ['collection', true], ['collection', false]]],
  ['bounced', [['hand', true], ['hand', false], ['bounced', true]]],
  ['handed-back', [['hand', true], ['hand', false], ['bounced', true], ['bounced', false]]],
] as const)('is %s after its last move', (state, steps) => {
  const moves = steps.map(([place, entering], i) => move(place, entering, '2026-12-01', i));
  expect(chequeStanding(moves).state).toBe(state);
});

it('orders moves of one day by entry, whatever order they come in', () => {
  const moves = [move('collection', true, '2026-12-01', 3), move('hand', true, '2026-12-01', 1), move('hand', false, '2026-12-01', 2)];
  expect(chequeStanding(moves).state).toBe('in-collection');
});

it('keeps the bounce in force while the cheque is out again, and names the latest one', () => {
  const again = [move('hand', true, '2026-11-01', 1), move('hand', false, '2026-11-02', 2), move('bounced', true, '2026-11-03', 3), move('bounced', false, '2026-11-04', 4), move('collection', true, '2026-11-04', 5)];
  expect(chequeStanding(again)).toEqual({ state: 'in-collection', bounce: { reference: 'mv-3', on: day('2026-11-03') } });
  const twice = [...again, move('collection', false, '2026-11-05', 6), move('bounced', true, '2026-11-05', 7)];
  expect(chequeStanding(twice).bounce?.reference).toBe('mv-7');
});

it('has no bounce in force once cashed', () => {
  const moves = [move('hand', true, '2026-11-01', 1), move('bounced', true, '2026-11-03', 2), move('bounced', false, '2026-11-04', 3), move('collection', true, '2026-11-04', 4), move('collection', false, '2026-11-05', 5), move('bank', true, '2026-11-05', 6)];
  expect(chequeStanding(moves)).toEqual({ state: 'cashed', bounce: null });
});

it('refuses a cheque without moves', () => {
  expect(() => chequeStanding([])).toThrow();
});
```

- [ ] **Step 2:** Run `src/modules/finance/domain/value/cheque-standing.spec.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `chequeStanding` by spec §5.2's table; an empty list throws a plain `Error`.
- [ ] **Step 4:** Run it again. Expected: PASS.
- [ ] **Step 5:** Add a test to `in-memory-sales-documents.spec.ts`: a cheque seeded with `moves: [{ to: 'bounced', date: '2026-12-20' }]` answers `state: 'bounced'` and `bounce.reference: 'chq-530-594227-b1'`; one with no `moves` answers `in-hand`.
- [ ] **Step 6:** Implement the seeding. A seeded cheque enters the hand on its voucher's date; each `to` adds a leaving move from where it is, then an entering move, except `passed-on` and `handed-back`, which only leave. Validate `to` with `@IsIn` and `date` with `@IsCalendarDate`.
- [ ] **Step 7: Add the Nosa moves read** to `receipts.sql.ts`, in three forms (`RECEIPT_CHEQUE_MOVES_SINCE_SQL`, `…_OF_CUSTOMER_SQL`, `…_BY_REFERENCES_SQL`). The first was run on Nosa on 2026-12-22:

```sql
SELECT CONVERT(varchar(40), c.cfcd_Key) AS chequeKey, d.det_Code AS detailCode,
       CONVERT(nvarchar(40), c.cfcd_Num) AS number,
       CONVERT(varchar(40), CAST(c.cfcd_Amount AS decimal(38, 0))) AS amount,
       t.tr_Key AS moveKey, CONVERT(char(10), a.art_Date, 23) AS date,
       acc.acc_Code AS account, CASE WHEN t.tr_Deb > 0 THEN 1 ELSE 0 END AS entering
FROM dbo._CFCDocs AS c
JOIN dbo._Dets AS d     ON d.det_Key = c.cfcd_DetKey
JOIN dbo._Transes AS t  ON t.tr_CFCDocKey = c.cfcd_Key AND t.tr_CFCDocRel IN (1, 2)
JOIN dbo._Accs AS acc   ON acc.acc_Key = t.tr_AccKey
JOIN dbo._Arts AS a     ON a.art_Key = t.tr_ArtKey
WHERE c.cfcd_Type = 0 AND EXISTS (
  SELECT 1 FROM dbo._CFCDocs AS r
  JOIN dbo._Transes AS rt ON rt.tr_CFCDocKey = r.cfcd_Key AND rt.tr_CFCDocRel = 2 AND rt.tr_Deb > 0
  JOIN dbo._Accs AS ra    ON ra.acc_Key = rt.tr_AccKey AND ra.acc_Code = N'1/103/02/02'
  JOIN dbo._Arts AS rv    ON rv.art_Key = rt.tr_ArtKey
  WHERE r.cfcd_Type = 0 AND r.cfcd_DetKey = c.cfcd_DetKey AND r.cfcd_Num = c.cfcd_Num
    AND r.cfcd_Amount = c.cfcd_Amount AND rv.art_Date >= CAST(@start AS date))
```

  `OF_CUSTOMER` adds `AND d.det_Code = @detailCode`. `BY_REFERENCES` replaces the date condition with `r.cfcd_Key` being one of `@chequeKeys`, matched as `holdingAsked` does.
- [ ] **Step 8:** In the adapter, map the accounts to places: `…/02/02` hand, `…/02/03` and `…/02/05` collection, `…/02/04` bounced, `1/101/01/01` bank. Any other account is ignored with a logged warning. A receipt cheque's moves are its own record's, plus those of records with a higher key, the same customer, number and amount, whose first move enters the bounced account. The reference is `mv-<moveKey>` and the order is `moveKey`.
- [ ] **Step 9:** Run `make backend/lint`, `make lint-architecture` and `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): read what became of a received cheque`.

### Task 4: The two decisions on the customer account (backend-engineer)

**Files:**
- Create: `domain/value/cheque-wait.ts`; `domain/events/cheque-returned-to-unpaid.event.ts`, `cheque-awaiting-collection.event.ts`; `domain/exceptions/cheque-not-bounced.exception.ts`, `bounced-cheque-unused.exception.ts`, `cheque-already-awaiting.exception.ts`, `cheque-is-bounced.exception.ts`; `application/commands/return-cheque/`, `application/commands/await-cheque/` (command, handler and handler spec, as `set-aside-receipt/`)
- Modify: `domain/customer-account.aggregate.ts`, `domain/value/account-amounts.ts`, `domain/value/account-entry.ts`
- Test: `domain/customer-account.aggregate.spec.ts`, `domain/value/account-amounts.spec.ts`

**Interfaces:**
- Consumes: `ChequeStanding` on `receipt.cheque` (Task 3).
- Produces, on `CustomerAccount`:

```ts
returnChequeToUnpaid(expectedVersion: number, receiptReference: string, receipt: Receipt | null, reason: string | null, describer: AccountDescriber, context: AccountWriteContext): void;
awaitCheque(expectedVersion: number, receiptReference: string, receipt: Receipt | null, reason: string | null, context: AccountWriteContext): void;
isAwaiting(receiptReference: string, bounceReference: string): boolean;
chequeWaits(): readonly StoredChequeWait[];
chequeWaitsSinceLoad(): readonly StoredChequeWait[];
receiptAmounts(receiptReference: string, amount: bigint | null, bounced: boolean): ReceiptAmounts;
```

- `StoredChequeWait = { id, receiptReference, bounceReference, act: SetAsideAct }`; `CustomerAccountState` gains `chequeWaits`.
- The pure `receiptAmounts`'s last parameter becomes `unusable: boolean` (set aside or bounced).
- `ACCOUNT_ACTIONS` gains `'return-cheque'` and `'await-cheque'`.
- Until Task 6 stores them, the persistence mapper loads `chequeWaits: []`.

- [ ] **Step 1: Write the failing tests** in the aggregate spec. The cheque is 8,000,000, bounced as `mv-3`, with 5,000,000 allocated and 3,000,000 moved to credit:
  - `returns every allocation and credit move of a bounced cheque in one write`: `activeSettlements()` is `[]`, `creditBalance()` is `0n`, `version()` rises by 1, `entriesSinceLoad()` has actions `['return-cheque', 'undo-allocation', 'undo-credit-move']` all with the same reason, and one event is recorded.
  - `changes nothing when credit the cheque brought was spent`: with 1,000,000 of the credit spent, throws `CreditAlreadySpent`; `activeSettlements()`, `version()` and the events are unchanged.
  - `awaits collection for one bounce only`: after `awaitCheque`, `isAwaiting('chq-1', 'mv-3')` is true and `isAwaiting('chq-1', 'mv-7')` is false; the settlements are unchanged; a second call for `mv-3` throws `ChequeAlreadyAwaiting`; one for `mv-7` succeeds.
  - `may return to unpaid a cheque already awaiting`.
  - `refuses both on a cheque that did not bounce`: `ChequeNotBounced`, also for a cash receipt.
  - `refuses both when nothing is active from the cheque`: `BouncedChequeUnused`.
  - `refuses both without a reason`, and `with a stale version`.
  - `refuses to allocate a bounced cheque or move it to credit`: `ChequeIsBounced`.
  - `allows a cheque cashed after its bounce to be allocated`.
- [ ] **Step 2:** In `account-amounts.spec.ts`: a bounced receipt of 8,000,000 with 5,000,000 allocated has `unallocated` `0n` and `allocated` `5_000_000n`.
- [ ] **Step 3:** Run both specs. Expected: FAIL.
- [ ] **Step 4:** Implement in the contract's check order, validating everything before changing anything. `credit-already-spent` compares the **sum** of the cheque's active credit moves with the balance.
- [ ] **Step 5:** Write the handlers over `writeOnAccount`. `ReturnChequeHandler`'s plan needs `concerns`: the receipt and the obligations of its active settlements. Spec each handler as `set-aside-receipt.handler.spec.ts` does.
- [ ] **Step 6:** Run `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): decide on a bounced cheque`.

### Task 5: Flags and reads (backend-engineer)

**Files:**
- Modify: `domain/value/account-flags.ts`, `domain/value/proforma-flags.ts`, `domain/value/settled-obligations.ts`, `application/queries/account-standing.ts`, `application/queries/customer-account.read-model.ts`, and the handlers of `get-customer-account`, `list-customer-accounts`, `list-proformas`, `get-proforma`
- Test: `domain/value/account-flags.spec.ts`, `domain/value/proforma-flags.spec.ts`, the four handler specs

**Interfaces:**
- Produces:

```ts
// account-flags.ts
export type BouncedChequeFlag = 'bounced-cheque' | 'bounced-cheque-awaiting';
export function bouncedChequeFlag(bounce: ChequeBounce | null, used: bigint, awaitedBounces: readonly string[]): BouncedChequeFlag | null;
```

- `ActiveSettlement` gains `awaitedBounces: readonly string[]`: the bounce references its account awaits for its receipt; `[]` for a credit spend. The reader answers `[]` until Task 6 joins the waits.

- [ ] **Step 1: Write the failing tests:**
  - `bouncedChequeFlag`: no bounce → null; bounce with `used` 0n → null; bounce used and not awaited → `bounced-cheque`; awaited → `bounced-cheque-awaiting`; an earlier bounce awaited → `bounced-cheque`.
  - Customer page: the receipt's flags, `canReturnToUnpaid`, `canAwaitCollection`, and `canAllocate` false.
  - Customer list: a bounced, partly allocated cheque adds nothing to `unallocated` and raises no `unallocated-receipt`.
  - Pro-forma list and page: flagged for an allocation from a bounced cheque; not for a credit spend; both flags when two cheques differ.
  - Pro-forma list: `receiptsByReferences` is called once, with the distinct receipts of the active allocations, and not at all when there are none.
- [ ] **Step 2:** Run the specs. Expected: FAIL.
- [ ] **Step 3:** Implement. Each flag list appends the two flags last, in the contract's order.
- [ ] **Step 4:** Run `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): flag bounced cheques on accounts and pro-formas`.

### Task 6: Persistence, HTTP and audit (backend-engineer)

**Files:**
- Modify: `backend/prisma/schema/finance.prisma` (and a generated migration), `infrastructure/persistence/customer-account.{mapper,repository,reader}.ts`, the implementation of `ObligationSettlements`, `infrastructure/http/finance-problems.ts`, `infrastructure/http/exception.mapper.ts`, `infrastructure/http/controllers/customer-account/` (controller and DTOs), `backend/src/modules/audit-logging/application/event-handlers/finance/` and its `index.ts`, `backend/src/modules/audit-logging/application/service/audit-log.repository.ts`, `backend/docs/openapi.*` (generated)
- Test: `infrastructure/customer-account.http.spec.ts`, `customer-account-audit.handlers.spec.ts`, `backend/test/integration/finance-receipts-credit.int-spec.ts`

**Interfaces:**
- Consumes: Tasks 3–5.
- Produces: the pinned HTTP contract.

- [ ] **Step 1:** Add the model `CustomerAccountChequeWait` (`customer_account_cheque_wait`), shaped like `CustomerAccountSetAside` without the brought-back columns, plus `bounceReference` (`bounce_reference`). Generate the migration `finance_cheques` by the procedure in `backend/CLAUDE.md`. It only adds a table.
- [ ] **Step 2:** Write failing HTTP tests: both routes answer 204; each new problem type answers 400 with its Persian detail; other roles get 403.
- [ ] **Step 3:** Write failing integration cases: a wait is saved with its audit entry, or neither is; a return undoes two settlements with one audit entry; of two racing returns one gets `customer-account-changed`.
- [ ] **Step 4:** Implement the persistence, controller, problems and the two audit handlers.
- [ ] **Step 5:** Run `make generate-swagger && make sync-api-contract`, then `make backend/lint`, `make lint-architecture` and `make backend/run-unit-tests`. Expected: green. The integration suite runs in Task 9's CI.
- [ ] **Step 6:** Commit: `feat(finance): bounced cheques over HTTP and in the audit log`.

### Task 7: The pages (frontend-engineer, after Task 6)

**Files:**
- Modify: `frontend/src/app/core/finance/customer-accounts-gateway.ts`, `proformas-gateway.ts`; `frontend/src/app/features/finance/account-labels.ts`, `proforma-labels.ts`, `customer-account-page.ts`; `frontend/src/app/features/audit-log/action-labels.ts` and the audit gateway's action type
- Test: each file's `.spec.ts`, and `customer-account-dialogs.spec.ts`

**Interfaces:**
- Consumes: the regenerated client.
- Produces: the accessible names in the pinned contract, which Task 8 uses.

- [ ] **Step 1: Write the failing tests:**
  - labels: the six states; `chequeStateText` gives «برگشتی ۱۴۰۵/۱۰/۰۲» for a bounce on 2026-12-23, and «-» without a split cheque; both flags; both history sentences.
  - page: the column «وضعیت چک»; each button only when its `can…` is true; each dialog posts the reason to its route; a refusal shows inside the open dialog; a 409 re-reads the page.
  - flag help texts: `bounced-cheque` «چکی که از آن تسویه شده برگشت خورده است؛ در بخش «دریافت‌ها» آن را به پرداخت‌نشده برگردانید یا در انتظار وصول بگذارید.»; `bounced-cheque-awaiting` «چک برگشتی در انتظار وصول است؛ اگر وصول نمی شود آن را به پرداخت‌نشده برگردانید.»
- [ ] **Step 2:** Run the specs. Expected: FAIL.
- [ ] **Step 3:** Implement, reusing `account-reason-dialog.ts` for both dialogs.
- [ ] **Step 4:** Run `make frontend/run-unit-tests`, `make frontend/lint` and `make lint-styles`. Expected: green. Commit: `feat(finance): show and decide on bounced cheques`.

### Task 8: Automate the scenarios (qa-engineer, parallel with Tasks 3–7)

**Files:**
- Create: `acceptance-tests/step-definitions/finance/cheques.steps.ts`, `acceptance-tests/screenplay/finance/cheques.ts`
- Modify: `acceptance-tests/screenplay/finance/sales-documents.ts` (seed `moves`), `acceptance-tests/specs/finance/cheques.feature` (untag)

- [ ] **Step 1:** Automate `cheques.feature`. Cheque moves come from the testing endpoint and preconditions from the API; the two decisions and what the pages show go through the UI. Reuse the steps of `receipts-and-credit.steps.ts` and define none twice.
- [ ] **Step 2:** Run `make acceptance-tests/typecheck` and `make acceptance-tests/lint`. Expected: green.
- [ ] **Step 3:** After Task 7, dispatch a scoped run with `-f paths="specs/finance/cheques.feature" -f acceptance-only=true` until every scenario passes.
- [ ] **Step 4:** Remove `@planned @task-finance-cheques`. Commit: `test(finance): cheques`.

### Task 9: Guardrails, docs and staging (orchestrator)

- [ ] **Step 1:** Run `make fix-violations`, then the wip-branch CI run (scoped if `make acceptance-scope` allows). Expected: green. Then a review.
- [ ] **Step 2:** Update the three finance `CLAUDE.md` places (root, backend module, frontend), and the big picture's §9 (area 5 done).
- [ ] **Step 3: By hand on staging, with the user:**
  - compare the cheque states of one customer with Nosa's cheque screens, including one that was passed on and came back;
  - ask the office about the 6 errand-runner cheques read as «وصول‌شده» without a bank entry (spec §5.2);
  - count the vouchers still showing «مغایرت چک» since 2026-10-01: about 1 is expected;
  - look for allocations made before Task 2 that now show «مغایرت دریافت», and redo them.

---

## Building the agreed scenarios

The director wrote `acceptance-tests/specs/finance/cheques.feature` (spec, "Scenarios") when the
stakeholder agreed, with Sina's confirmation of spec §8. It stands in for Task 1, Step 1, and that
agreement is Task 1, Step 3's checkpoint. Task 1, Step 2 (the roadmap) is still to do. Nothing is
replaced or removed: the feature is new, and every scenario of `receipts-and-credit.feature` still
holds.

### Task 10: Turn the pending steps into real ones (qa-engineer; part of Task 8)

**Files:**
- Delete: `acceptance-tests/step-definitions/finance/finance-cheques.planned.steps.ts`
- Create/modify: as Task 8 (`cheques.steps.ts`, `screenplay/finance/cheques.ts`,
  `screenplay/finance/sales-documents.ts`)

- [ ] **Step 1:** Replace every pending definition in `finance-cheques.planned.steps.ts` by a real one
  in `cheques.steps.ts`, with parameters (`{actor}`, `{actorName}`, `{receipt}`, `{string}`) so one
  definition covers each family of steps:
  - «(اینکه )گردش چک {string} در نوسا {string} باشد» and «پس از آن گردش چک {string} در نوسا {string}
    باشد»: parse the list (spec, "Scenarios") into seeded `moves`; the second appends to the moves
    already seeded for that cheque.
  - «{actorName} {receipt} را با دلیل {string} در انتظار وصول گذاشته باشد» and «… به پرداخت‌نشده
    برگردانده باشد» through the API; «{actor} {receipt} را با دلیل {string} به پرداخت‌نشده برمی
    گرداند», «… در انتظار وصول می گذارد» and the «تلاش می کند …» forms through the UI dialogs, the
    refused ones through the API.
  - «وضعیت {receipt} {string} باشد», «هشدار حساب مشتری {string} {string} باشد», «هشدار {receipt} در
    حساب مشتری {string} {string} باشد», «{receipt} هشدار چک برگشتی نداشته باشد», «پیش‌فاکتور {string}
    هشدار چک برگشتی نداشته باشد», the two «… و بدون هشدار در دریافت‌های آن باشد» checks and «سابقه
    حساب مشتری {string} شامل {string} با دلیل {string} باشد».
  - Add «چک برگشتی» → 400 `cheque-bounced` to `REFUSALS` in `receipts-and-credit.steps.ts` rather
    than defining «پیغام خطای چک برگشتی نشان داده شود» a second time.
- [ ] **Step 2:** Delete `finance-cheques.planned.steps.ts` in the same commit, so no step is defined
  twice. Run `make acceptance-tests/typecheck` and `make acceptance-tests/lint`. Expected: green, and a
  dry run reports no undefined or ambiguous step in `cheques.feature`.

### Task 11: Untag the feature (qa-engineer; Task 8, Step 4)

- [ ] **Step 1:** After the scoped run of Task 8, Step 3 passes every scenario, remove
  `@planned @task-finance-cheques` from the feature line of `cheques.feature`. No other tag or line
  changes.
- [ ] **Step 2:** Commit with Task 8's: `test(finance): cheques`.
