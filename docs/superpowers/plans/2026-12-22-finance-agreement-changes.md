# Finance area 7b (changes of agreement) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. In this repo, `/develop-feature` and the three project agents do the work (root `CLAUDE.md`).

**Goal:** Let finance users void a paid pro-forma, close one without leaving unused prepayment owed, and record that a new pro-forma replaces or extends another, with no money lost or counted twice.

**Architecture:** Pure functions work out what ending a pro-forma releases and frees. The customer's account applies it (undone settlements, moves to credit, a new `release` settlement kind) in the same transaction as the pro-forma's move. Links live on the new pro-forma's record; a replacement writes both pro-formas and the account together.

**Tech Stack:** NestJS, CQRS, Prisma, Postgres; Angular Material; Cucumber + Serenity/JS.

**Spec:** `docs/superpowers/specs/2026-12-22-finance-agreement-changes-design.md`

## Global Constraints

- **Areas 5 (#183), 6 (#184), 3b (#185) and 7 (#186) are built first.** This plan uses their names: `ObligationSource`, `exclusively`, a cheque's `bounce`, the settlement kinds `return` and `return-credit`. If one was built under another name, use the built one.
- Nothing from Nosa is stored but opaque references (D4). No test reaches Nosa (D9). No new Nosa query.
- Nosa is read before a lock is taken, one query per source per request.
- Money is `bigint` Rial until the HTTP view. Reasons are trimmed, 1–500 characters. "Now" is the framework clock.
- Roles: `FINANCE_ROLES`. No System Admin exception. Nothing is ever deleted.
- Persian, RTL, Jalali, `cablan-design-system`.
- Backend paths below are under `backend/src/modules/finance/` unless they start with another folder.
- Heavy checks run in CI on the wip branch.

## Review Focus

- **A receipt paying two pro-formas, one of them voided:** only that one's allocation is freed. Test in Task 3.
- **A payment recorded while the void dialog is open:** the void is refused, not carried out with other amounts. Test in Task 6.
- **Close, reopen, close again:** the second close releases the right amount, and the first one's credit isn't given twice. Test in Task 3.
- **Two users replacing one old pro-forma at the same moment:** one is refused, and money moves once. Integration test in Task 5.
- **The new pro-forma leaves Nosa after replacing the old one:** the link can still be removed, and the old one reopened. Test in Task 7.

## Pinned contract

Extends the contracts of areas 0–7 and 3b. All routes are under `/api`.

**Values**
- `LinkKind`: `replacement` «جایگزین» | `add-on` «الحاقیه».
- `EndingBlocker`, checked in this order: `converted-invoices` (void only) | `unconverted-invoice` | `other-account` | `bounced-cheque` | `no-detail-code` (close only).

**`ProformaDetailView`** gains:

```ts
endings: { void: EndingView | null; close: EndingView | null };  // null when the status doesn't allow the move
link: LinkView | null;                                           // its own link in force
linkedFrom: LinkView[];                                          // links in force that point at it: the replacement first, then add-ons by number
canLink: boolean;                                                // awaiting or approved, a detail code, no link in force
termsProposal: { fromNumber: string; terms: ProposedTermView[] } | null;

EndingView = { blockedBy: EndingBlocker | null; released: number; toCredit: number;   // 0 when blocked
  rows: { obligationId: string; title: string; released: number; toCredit: number }[] };
LinkView = { kind: LinkKind; reference: string; number: string | null; status: ProformaStatusName; // the other pro-forma; number null when not in Nosa
  holder: string; holderVersion: number;                                              // the new pro-forma's reference and version, for a removal
  reason: string | null; by: string; at: string };
ProposedTermView = the terms view's entered fields, with `dueDate` and `deliveryNumber` null where spec §5.5 leaves them empty
```

- `allowedMoves` leaves out `void` or `close` when its ending is blocked, and `reopen` while a replacement points at it. Payments no longer leave `void` out.
- `termsProposal` is set only for an add-on with no terms, awaiting or approved, whose original is in Nosa and has terms.
- `ObligationView` and `AccountObligationView` gain `released: number` (`null` for forecasts in the first). `settled` leaves it out; `stillOwed` = amount − settled − released.
- History entries gain `linkedProforma: { reference: string; number: string | null } | null`. New moves on the new pro-forma: `link-replacement` «ثبت جایگزینی», `link-add-on` «ثبت الحاقیه», `remove-link` «حذف پیوند». The old one's `void` or `close` made by a replacement carries `linkedProforma`.
- The account's history gains `free-proforma` «آزادسازی دریافتی‌های پیش‌فاکتور <n>» (amount: the total to credit) and `undo-release` «برگشت آزادسازی پیش‌پرداخت پیش‌فاکتور <n>». As area 5's `return-cheque`, the first is followed by one entry for each settlement undone or made.

**`GET /finance/proformas/:reference/link-candidates`** → `{ items: [{ reference, number, date, finalAmount, status, replacement: { endsAs: 'void' | 'closed' | null, ending: EndingView | null, refusal: 'already-replaced' | 'circular' | null }, addOn: { refusal: 'void' | 'circular' | null } }] }`: the same customer's other pro-formas from the start date on, newest first. `endsAs` and `ending` are null when it is already void or closed.

**Writes**, all `POST`, 204:

| Route | Body | Checks, in order |
|---|---|---|
| `…/voiding`, `…/closure` | area 1's, plus `expectedToCredit?` and `expectedReleased?` (integers ≥ 0, absent = 0) | area 1's to the reason; the ending's blocker; `proforma-ending-changed` |
| `…/reopening` | unchanged | area 1's to the move; `proforma-replaced`; the reason |
| `…/link` | `{ kind, targetReference, expectedVersion, expectedTargetStatus, expectedToCredit?, expectedReleased?, reason? }` | 404 `proforma-not-found`; `proforma-changed`; `proforma-not-linkable`; `proforma-already-linked`; 404 `linked-proforma-not-found`; `linked-proforma-of-another-customer`; `proforma-status-changed` (the target's); `proforma-link-circular`; replacement: `proforma-already-replaced`, or add-on: `proforma-void`; the reason (replacement); the ending's blocker; `proforma-ending-changed` |
| `…/link-removal` | `{ expectedVersion, reason? }`, `:reference` being the holder | 404 `proforma-link-not-found`; `proforma-changed`; the reason |

`link-removal` doesn't need the pro-forma in Nosa. All new problems are 409 except the 404s:

| Problem | Detail |
|---|---|
| `proforma-has-converted-invoices`, `proforma-settled-from-another-account` | areas 3's and 4's |
| `proforma-has-unconverted-invoices` | «ابتدا فاکتورهای این پیش‌فاکتور را تبدیل کنید.» |
| `proforma-cheque-bounced` | «چک برگشتی این پیش‌فاکتور هنوز وصول نشده است؛ ابتدا آن را به پرداخت‌نشده برگردانید.» |
| `proforma-without-detail-code` | «این پیش‌فاکتور مشتری مشخصی ندارد؛ ابتدا کد تفصیلی آن را در نوسا اصلاح کنید.» |
| `proforma-ending-changed` | «دریافتی‌ها یا تعهدات این پیش‌فاکتور تغییر کرده است؛ دوباره ببینید.» |
| `proforma-replaced` | «این پیش‌فاکتور جایگزین شده است؛ ابتدا پیوند جایگزینی را حذف کنید.» |
| `proforma-not-linkable` | «برای پیش‌فاکتور باطل، مختومه یا بدون مشتری پیوند ثبت نمی شود.» |
| `proforma-already-linked` | «این پیش‌فاکتور پیوند دیگری دارد؛ ابتدا آن را حذف کنید.» |
| `linked-proforma-not-found` | «پیش‌فاکتور قبلی یافت نشد.» |
| `linked-proforma-of-another-customer` | «پیش‌فاکتور قبلی برای مشتری دیگری است.» |
| `proforma-link-circular` | «این دو پیش‌فاکتور از قبل به هم پیوند دارند.» |
| `proforma-already-replaced` | «پیش‌فاکتور قبلی از پیش جایگزین شده است.» |
| `proforma-void` | «برای پیش‌فاکتور باطل الحاقیه ثبت نمی شود.» |
| `proforma-link-not-found` | «این پیوند یافت نشد.» |

**Audit log**
- `Proforma`, on the new one: `LinkedAsReplacement` «ثبت جایگزینی پیش‌فاکتور», `LinkedAsAddOn` «ثبت الحاقیه پیش‌فاکتور», `LinkRemoved` «حذف پیوند پیش‌فاکتور»; lines `linkedProforma` and `reason` when given.
- The old one's `Voided` or `Closed` gains the line `linkedProforma` when a replacement made it.
- `CustomerAccount`: `ProformaMoneyFreed` «آزادسازی دریافتی‌های پیش‌فاکتور» (lines `proforma`, `credit`, `released`, `reason`, each only when present) and `ReleaseUndone` «برگشت آزادسازی پیش‌پرداخت» (lines `proforma`, `released`, `reason`).

**UI names**
- Page region «پیوندها»: buttons «ثبت جایگزینی» and «ثبت الحاقیه» while `canLink`; each link reads «جایگزین پیش‌فاکتور <n>», «الحاقیه پیش‌فاکتور <n>», «جایگزین‌شده با <n>» or «دارای الحاقیه <n>», with the status, the reason, a link to that page, and a button «حذف پیوند <n>».
- Link dialogs, titled as their buttons: select «پیش‌فاکتور قبلی» (replacement) or «پیش‌فاکتور اصلی» (add-on), textarea «دلیل», «انصراف» / «ثبت».
- The void, close and replacement dialogs show table «اثر بر پیش‌پرداخت» with «تعهد», «آزادشده», «به اعتبار مشتری», and the total «به اعتبار مشتری: <n> ریال»; none when both amounts are 0.
- A blocked void or close shows its detail sentence where the button would be.
- Terms dialog with a proposal: the note «پیشنهاد بر اساس شرایط پیش‌فاکتور <n>».
- Obligation details: «آزادشده با مختومه شدن: <n>».

---

### Task 1: Gherkin and roadmap (orchestrator; checkpoint)

**Files:**
- Create: `acceptance-tests/specs/finance/agreement-changes.feature`
- Modify: `receipts-and-credit.feature` and `invoice-conversion.feature` beside it, `docs/superpowers/specs/2026-12-08-finance-sales-receivables-big-picture-design.md`

- [ ] **Step 1:** Write the feature in Persian, tagged `@planned @task-finance-agreement-changes`, with the background and step wording of `receipts-and-credit.feature` (pro-forma 1405090801 of الکتریک پارس, 100,000,000, prepayment 30,000,000; receipt 520 of 20,000,000; cheques 594227 and 594228) and a new pro-forma 1405100501 of 80,000,000 for the same customer. Rules, one or more examples each:
  1. Void with 20,000,000 of receipt 520 and cheque 594227 (8,000,000) allocated: status void, credit 28,000,000, nothing owed, and the تراز's «وصول‌شده» and «چک‌های دریافتی» unchanged.
  2. Void of one paid from credit: the credit is back.
  3. Void refused with a converted invoice, an unconverted one, and a bounced cheque, undecided or awaiting collection.
  4. Close, spec §5.2's example, paid and unpaid.
  5. Close when invoices used the whole prepayment: nothing is released.
  6. Reopen after a close: 30,000,000 owed on the prepayment less what still pays it, and credit unchanged.
  7. Replace one never approved, one approved and not invoiced, one partly invoiced, and one already void: how the old one ends, and the credit.
  8. The new one starts with no terms and no payment, and its prepayment can be paid from that credit.
  9. A replaced one can't be reopened until the link is removed; removing it changes no status and no credit.
  10. Replacement refused: another customer's, no reason, already replaced, a circle.
  11. An add-on leaves the original as it was, and its terms dialog offers spec §5.5's example.
  12. Links show on both pages. The three finance roles can do all this; the others can't.
- [ ] **Step 2:** In `receipts-and-credit.feature`: take void out of the rule «پیش‌فاکتوری که تعهد تسویه‌شده دارد…» and its outline; the close example with 5,000,000 allocated now ends with prepayment settled 0, owed 0 and credit 5,000,000; the offered moves become «ابطال، مختومه کردن». In `invoice-conversion.feature`, the row that closes 1405090801 and then expects «پیش‌فاکتور تأییدشده نیست» for invoice 10347 registers that invoice after the close. Look for the same setup in the features of areas 5–7 and 3b.
- [ ] **Step 3:** Update the roadmap's §6 (row 7 as area 7's design says, new row 7b) and §9 «Next».
- [ ] **Step 4:** Checkpoint: the user and Sina approve, and Sina confirms the four points of spec §8. U3 changes the BRD, so nothing below starts before this.

### Task 2: What an ending does, as pure functions (backend-engineer)

**Files:**
- Create: `domain/value/proforma-ending.ts`, `domain/value/terms-proposal.ts`, and a `.spec.ts` for each
- Modify: `domain/value/settled-obligations.ts` and its spec

**Interfaces:**
- Produces:

```ts
export interface PrepaymentStanding { readonly obligationId: string; readonly amount: bigint; readonly settled: bigint } // in term order
export interface PrepaymentRelease { readonly obligationId: string; readonly released: bigint; readonly freed: bigint }
export function releaseUnused(prepayments: readonly PrepaymentStanding[], used: bigint): PrepaymentRelease[]; // in term order, rows of 0 left out
export interface FreedSettlement { readonly settlement: ActiveSettlement; readonly freed: bigint } // 0 < freed <= its amount
export function settlementsToFree(rows: readonly { readonly obligationId: string; readonly freed: bigint }[], settled: SettledObligations): FreedSettlement[]; // newest first
export type EndingBlocker = 'converted-invoices' | 'unconverted-invoice' | 'other-account' | 'bounced-cheque' | 'no-detail-code';
export interface ProformaEnding { readonly blockedBy: EndingBlocker | null; readonly rows: readonly PrepaymentRelease[]; readonly freed: readonly FreedSettlement[]; readonly released: bigint; readonly toCredit: bigint }

export interface ProposedTerm { readonly prepayment: boolean; readonly amount: TermAmount; readonly methods: readonly PaymentMethod[];
  readonly due: { readonly basis: DueBasis; readonly date: null; readonly days: number | null; readonly deliveryNumber: number | null } }
export function proposeAddOnTerms(original: { terms: SettlementTerms; finalAmount: bigint }, addOn: { finalAmount: bigint; deliveries: DeliverySchedule }): ProposedTerm[];

// SettledObligations
without(settlementIds: ReadonlySet<string>): SettledObligations; // keeps readUnderLock
releasedOn(obligationId: string): bigint;                        // settledOn() includes it
```

- [ ] **Step 1: Write the failing ending tests** (M = 1,000,000):
  - one prepayment 30M, settled 20M, used 6M → released 24M, freed 14M;
  - the same, settled 0 → released 24M, freed 0; settled 30M → released 24M, freed 24M;
  - 10M unpaid then 20M paid, used 6M → `[10M/0, 14M/14M]`;
  - two unpaid of 10M and 20M, used 6M → `[4M/0, 20M/0]`;
  - used 30M of 30M, and used above the total (a final amount that fell) → `[]`;
  - freeing 14M from an allocation of 12M then a later credit spend of 8M → the spend 8M, the allocation 6M;
  - a `release` or a `return` is never freed.
- [ ] **Step 2: Write the failing proposal tests:**
  - 100M (30M, 35M, remainder) for an add-on of 20M → 6M, 7M, remainder;
  - fixed 30M and 70M, no remainder → 6M, remainder; 30%, 70% → copied;
  - a fixed amount that scales below 1 Rial is offered as 1;
  - a date term has no date; «30 روز پس از فاکتور تحویل 1» keeps its days, and its delivery only when the add-on's schedule has number 1; an after-approval term is copied.
- [ ] **Step 3:** Run both specs. Expected: FAIL. Implement. Run again. Expected: PASS. Commit: `feat(finance): what ending a pro-forma releases and frees`.

### Task 3: Free and release on the customer's account (backend-engineer)

**Files:**
- Create: `domain/events/proforma-money-freed.event.ts`, `domain/events/release-undone.event.ts`
- Modify: `domain/customer-account.aggregate.ts`, `domain/value/account-settlement.ts`, `account-amounts.ts`, `account-entry.ts`, and their specs

**Interfaces:**
- Consumes: `ProformaEnding`.
- Produces:

```ts
// ACCOUNT_SETTLEMENT_KINDS gains 'release': an obligation, no receipt
// CustomerAccount
freeProforma(proformaReference: string, ending: ProformaEnding, reason: string, context: AccountWriteContext, describer: AccountDescriber): void;
undoReleases(proformaReference: string, reason: string, context: AccountWriteContext): boolean; // false, and nothing written, when it has none
```

Neither takes an expected version: the caller holds the customer's lock, and the save still checks the loaded one.

- [ ] **Step 1: Write the failing tests:**
  - voiding with 20M of a receipt and 5M of credit on the prepayment: both undone, one `credit-move` of 20M on the same receipt, `creditBalance()` up by 25M, one version, one event;
  - that receipt's `receiptAmounts`: allocated down 20M, to credit up 20M, unallocated unchanged;
  - closing with 14M freed of a 20M allocation: it is undone and made again at 6M, a `credit-move` of 14M, a `release` of 24M, and the obligation owes 0;
  - a partly freed credit spend is made again at its remainder, with no `credit-move`;
  - a receipt that also pays another pro-forma keeps that allocation;
  - `creditBalance()` ignores `release`; `obligationSettled` counts it;
  - `undoReleases` undoes only that pro-forma's, and leaves the credit; close, undo, close again with the prepayment unpaid releases 24M and frees 0;
  - area 4's undo of a single settlement can't reach a `release`;
  - a settlement in the ending that the account doesn't hold as active is a plain `Error`.
- [ ] **Step 2:** Run the specs. Expected: FAIL. Implement. Run `src/modules/finance/domain`. Expected: PASS, with area 4's, 5's and 7's specs unchanged. Commit: `feat(finance): free a pro-forma's payments to credit`.

### Task 4: Links and endings on the pro-forma's record (backend-engineer)

**Files:**
- Create: `domain/value/proforma-link.ts`, `domain/events/proforma-linked.event.ts`, `domain/events/proforma-link-removed.event.ts`, one exception per new problem type
- Modify: `domain/proforma-status.aggregate.ts`, `domain/value/proforma-status-name.ts`, `proforma-move.ts`, `domain/events/proforma-status-moved.event.ts`, and their specs

**Interfaces:**
- Consumes: Task 2.
- Produces:

```ts
export type LinkKind = 'replacement' | 'add-on';
export interface ProformaLinkView { readonly id: string; readonly kind: LinkKind; readonly targetReference: string; readonly reason: string | null;
  readonly by: ProformaActor; readonly at: Date; readonly removal: { by: ProformaActor; at: Date; reason: string; version: number } | null }

export interface EndingFacts { readonly linked: readonly LinkedInvoice[]; readonly settled: SettledObligations;
  readonly detailCode: string | null; readonly bouncedReceipts: ReadonlySet<string> } // receipts with a bounce in force
// ProformaStatus
endingBy(move: 'void' | 'close', facts: EndingFacts): ProformaEnding;
voidProforma(expected, reason, context, ending: ProformaEnding, replacedBy?: string | null): void;  // close() the same
reopen(expected, reason, context, replaced: boolean): void;
allowedMoves(settled: SettledObligations, endings: { void: ProformaEnding | null; close: ProformaEnding | null }, replaced: boolean): ProformaMoveName[];
linkTo(expectedVersion: number, kind: LinkKind, targetReference: string, targetNumber: string, reason: string | null, context: ProformaWriteContext): void;
removeLink(expectedVersion: number, reason: string | null, context: Omit<ProformaWriteContext, 'proforma' | 'settled'>, subject: { number: string | null; customerName: string | null; targetNumber: string | null }): void;
link(): ProformaLinkView | null;                 // the one in force
```

The checks that need other records (`proforma-already-replaced`, circles, the customer) belong to Task 7's handler.

- [ ] **Step 1: Write the failing ending tests**, on spec §5.2's pro-forma:
  - close after the 20M invoice, 20M paid → released 24M, to credit 14M; the prepayment stays active and the forecasts go out;
  - used counts active conversions only, and a returned invoice's share still counts;
  - each blocker, and their order when several hold; a linked invoice of 0 blocks nothing; `bounced-cheque` only when that cheque's money would be freed;
  - `no-detail-code` only when something would be released;
  - void while awaiting: nothing released, never blocked, also with a linked invoice;
  - a void with payments goes through, and each obligation is out as «باطل»; step back with payments is still refused;
  - `settlementFlags` after close and reopen shows no mismatch.
- [ ] **Step 2: Write the failing link tests:** each status; a second link while one is in force, and after a removal; a replacement without a reason; an add-on without one; removal of none, without a reason, and at a stale version; each write adds one history entry with its target.
- [ ] **Step 3:** Run the specs. Expected: FAIL. Implement; a void checks its obligations against `context.settled.without(<freed ids>)`. Rewrite the two unit tests that pin void as refused by a payment (`proforma-status.settled.spec.ts`, `move-proforma.handler.spec.ts`). Run `src/modules/finance/domain`. Expected: PASS. Commit: `feat(finance): pro-forma links and paid endings`.

### Task 5: Store it (backend-engineer)

**Files:**
- Create: `application/service/proforma-link.reader.ts`, its Prisma implementation, `backend/test/integration/finance-agreement-changes.int-spec.ts`
- Modify: `backend/prisma/schema/finance.prisma` and its migration (created with Prisma), `infrastructure/persistence/proforma-status.{mapper,repository}.ts`, `customer-account.mapper.ts`, `obligation-settlements.ts`, the in-memory repositories in `application/support/`

**Interfaces:**
- Produces:

```ts
export abstract class ProformaLinkReader { // on the write's transaction
  inForce(): Promise<readonly { holder: string; holderVersion: number; link: ProformaLinkView }[]>; // every link in force; a small table
}
```

New table `proforma_link`: `id`, `reference` (foreign key to the record), `position`, `kind`, `target_reference` (no foreign key: an untouched pro-forma has no record), `reason`, who and when, and the removal's five columns set together. Partial unique indexes, as area 7's: `reference` where not removed; `target_reference` where not removed and `kind = 'replacement'`. `proforma_status_move` gains `linked_reference`. The settlement kind needs no migration.

- [ ] **Step 1: Write the integration tests:** a replacement of a partly paid pro-forma reads back equal on all three records; it rolls back whole when its audit entry fails; two replacements of one old pro-forma racing → one refused, credit given once; a payment racing a void → one refused; a reopen of the old one racing its replacement → one refused; a removed link stays stored, and the same pair can be linked again.
- [ ] **Step 2:** Implement, turning a unique violation on the second index into `ProformaAlreadyReplaced`. Run `make backend/run-unit-tests`. Expected: green. The integration spec runs in the wip branch's CI. Commit: `feat(finance): store pro-forma links`.

### Task 6: Void, close and reopen over HTTP (backend-engineer)

**Files:**
- Create: `application/commands/proforma-ending-write.ts`, `backend/src/modules/audit-logging/application/event-handlers/finance/` handlers for the two account events
- Modify: `application/commands/move-proforma/`, `application/queries/get-proforma/`, `get-customer-account/`, `proforma.read-model.ts`, `customer-account.read-model.ts`, the views, DTOs, `finance-problems.ts`, `exception.mapper.ts`, `proforma-status.http.spec.ts`

**Interfaces:**
- Consumes: Tasks 2–5.
- Produces, for Task 7:

```ts
export interface EndingRequest { readonly move: 'void' | 'close'; readonly expectedStatus: ProformaStatusName; readonly reason: string | null;
  readonly expectedToCredit: bigint; readonly expectedReleased: bigint; readonly replacedBy: string | null }
export function readEndingFacts(sources, proforma: ProformaSummary): Promise<EndingSources>;           // Nosa, before the lock
export function endProforma(sources, facts: EndingSources, record: ProformaStatus, context: ProformaWriteContext, request: EndingRequest): Promise<void>; // under the lock; saves both records
```

- [ ] **Step 1: Write the failing handler tests:**
  - a void and a close with payments write both records, and one with nothing to free writes no account;
  - `proforma-ending-changed` when a payment came in since, and when the body has no amounts but there is something to release;
  - a payment under the lock from a receipt not read before it → `proforma-ending-changed`;
  - reopening a closed one undoes its releases; one with none writes no account; a replaced one is refused;
  - the detail's `endings` and `allowedMoves` for each blocker, `released` on both pages, and receipts read once.
- [ ] **Step 2:** Run them. Expected: FAIL. Implement: void, close and reopen take the customer's lock. Run again. Expected: PASS.
- [ ] **Step 3: Write the failing HTTP tests:** the new shapes, each new problem with its Persian detail, 403 outside finance, 503, both audit entries. Implement. Expected: PASS.
- [ ] **Step 4:** Run `make generate-swagger && make sync-api-contract`, `make backend/lint`, `make lint-architecture`, `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): void and close a paid pro-forma`.

### Task 7: Links over HTTP (backend-engineer)

**Files:**
- Create: `application/commands/link-proforma/`, `application/commands/remove-proforma-link/`, `application/queries/list-link-candidates/`, `infrastructure/agreement-changes.http.spec.ts`, audit handlers for the two link events
- Modify: `application/queries/get-proforma/`, the pro-forma controller, views and DTOs, `finance-problems.ts`, `exception.mapper.ts`, `infrastructure/finance.module.ts`

**Interfaces:**
- Consumes: Tasks 4–6. Produces: the rest of the pinned contract.

- [ ] **Step 1: Write the failing handler tests:**
  - a replacement ends the old one as void or closed (closed once it has an active conversion), or leaves a void or closed one as it is;
  - every check of the contract, in its order; a circle of two and of three;
  - an add-on writes only the new one's record;
  - removal with the new one gone from Nosa, and with the old one gone; the old one can then be reopened;
  - the candidates: only the same customer's, never itself, the refusals, and `invoicesLinkedSince` and `proformasSince` called once each;
  - the detail's `link`, `linkedFrom` and `termsProposal`, with `proformasSince` read only when there is a link.
- [ ] **Step 2:** Run them. Expected: FAIL. Implement: both pro-formas read from Nosa first, then the customer's lock, then both records; the old one is ended through `endProforma` before the new one is saved. Run again. Expected: PASS.
- [ ] **Step 3: Write the failing HTTP tests:** the 200 shapes, each new problem, 403, 401, 503, the three audit entries and the old one's `linkedProforma` line. Implement. Expected: PASS.
- [ ] **Step 4:** Add a sales-plan test to `sales-plan.http.spec.ts`: voiding a paid pro-forma changes no receipt column and raises `waiting.credit`; a released part is in no column and not overdue. Expected: PASS with no change to the plan's code.
- [ ] **Step 5:** Run Task 6 Step 4's commands. Expected: green. Commit: `feat(finance): replacement and add-on pro-formas`.

### Task 8: The pages (frontend-engineer, after Task 7)

**Files:**
- Create in `frontend/src/app/features/finance/`: `proforma-link-dialog.ts`, `proforma-unlink-dialog.ts`, `proforma-links.ts` (the «پیوندها» region), `proforma-ending-summary.ts` (the table the three dialogs share), and a `.spec.ts` for each
- Modify: `proforma-page.ts`, `proforma-reason-dialog.ts`, `proforma-terms-dialog.ts`, `customer-account-page.ts`, `proforma-labels.ts`, `settlement-labels.ts`, `account-labels.ts`, `server-errors.ts`; `frontend/src/app/core/finance/proformas-gateway.ts`, `customer-accounts-gateway.ts`; the audit-log gateway's labels; `frontend/a11y/accessibility.spec.ts`

- [ ] **Step 1: Write the failing tests:**
  - void and close dialogs show the rows and total, send both amounts, and show neither table nor total when both are 0;
  - a blocked move shows its sentence and no button;
  - the link dialog: a refused choice is disabled with its reason; choosing one shows how it ends and its amounts; a replacement needs a reason, an add-on doesn't; the "not in the plan yet" sentence only for an approved old one and an awaiting new one; it sends the version, status and amounts it showed;
  - a stale 409 makes the page read again; any other refusal stays in the dialog;
  - the region on both sides, a pro-forma not in Nosa by its reference, and removal from either page sending `holder` and `holderVersion`;
  - the terms dialog opens on the proposal with its note, empty fields required, and saves nothing by itself;
  - the obligation details' released line; the history and audit labels.
- [ ] **Step 2:** Run them. Expected: FAIL. Implement. Run again. Expected: PASS.
- [ ] **Step 3:** Add the link dialog, filled and refused, and the void dialog with amounts to the accessibility spec.
- [ ] **Step 4:** Run `make frontend/run-unit-tests`, `make frontend/lint`, `make lint-styles`. Expected: green. Commit: `feat(finance): change an agreement from the pro-forma page`.

### Task 9: Automate the scenarios (qa-engineer, parallel with Tasks 2–8)

**Files:**
- Create: `acceptance-tests/step-definitions/finance/agreement-changes.steps.ts`, `acceptance-tests/screenplay/finance/agreement-changes.ts`
- Modify: the existing steps that void or close through the API; the new feature (untag)

- [ ] **Step 1:** Automate the feature. Nosa's data goes through the testing endpoints and earlier decisions through the API. Voiding, closing, linking and what the pages show go through the UI. Refusals with no button go through the API. Define no step twice.
- [ ] **Step 2:** The existing API steps for void and close first read the pro-forma and send its `endings` amounts.
- [ ] **Step 3:** Run `make acceptance-tests/typecheck` and `make acceptance-tests/lint`. Expected: green.
- [ ] **Step 4:** After Task 8, dispatch a scoped run with `-f paths="specs/finance" -f acceptance-only=true` until every scenario passes. Remove the two tags. Commit: `test(finance): changes of agreement`.

### Task 10: Guardrails, docs and staging (orchestrator)

- [ ] **Step 1:** Run `make fix-violations`, then the wip branch's CI run (scoped if `make acceptance-scope` allows). Expected: green. Then a review, with Tasks 3, 4 and 6 read closely.
- [ ] **Step 2:** Update the finance parts of the root, backend module and frontend `CLAUDE.md`, and the roadmap's §9 (area 7b done, 8 next).
- [ ] **Step 3: By hand on staging, with the user:** link two real pro-formas of one customer as an add-on, check both pages, and remove the link. Try a void or a replacement only on a pro-forma the sales team says is really cancelled or replaced.

## Building the agreed scenarios

Must be finished first: #183, #184, #185, #186

The scenarios agreed in the Director chat are listed in the spec's "Scenarios" section. They are in
`acceptance-tests/specs/finance/agreement-changes.feature` (new), `receipts-and-credit.feature` (a rule
changed) and `invoice-conversion.feature` (an outline changed, a scenario added). These steps belong to
Task 9. Its Step 4 (the scoped run until every scenario passes) still applies.

### Task 9a: Swap the replaced scenarios for the agreed ones (qa-engineer, with Task 9)

**Files:**
- Modify: `acceptance-tests/specs/finance/receipts-and-credit.feature`, `acceptance-tests/specs/finance/invoice-conversion.feature`

- [ ] **Step 1:** In `receipts-and-credit.feature`, delete the old rule «پیش‌فاکتوری که تعهد تسویه‌شده دارد تا برگشت تسویه‌ها باطل نمی شود، به در انتظار تأیید برنمی گردد، شرایط تسویه‌اش تغییر نمی کند و تبدیل فاکتورش برنمی گردد» with all its scenarios. The tagged rule at the end of the file replaces it. Move that rule into the old one's place.
- [ ] **Step 2:** In `invoice-conversion.feature`, delete the old outline «تبدیل فاکتور پذیرفته نمی شود» from the rule «فقط فاکتور پیش‌فاکتور تأییدشده‌ای که شرایط تسویه‌اش کامل است و با مبلغ نهایی نوسا مغایرت ندارد تبدیل می شود». The tagged outline «تبدیل فاکتور پیش‌فاکتور تأییدنشده، ناقص، مغایر یا تکراری پذیرفته نمی شود» and the scenario «فاکتوری که پس از مختومه شدن رسیده تا بازگشایی تبدیل نمی شود» stay.
- [ ] **Step 3:** Remove `@planned @task-finance-agreement-changes` from the feature line of `agreement-changes.feature`, from the rule in `receipts-and-credit.feature`, and from the two scenarios in `invoice-conversion.feature`.

### Task 9b: Real step definitions for the pending ones (qa-engineer, with Task 9)

**Files:**
- Delete: `acceptance-tests/step-definitions/finance/finance-agreement-changes.planned.steps.ts`
- Create/Modify: `acceptance-tests/step-definitions/finance/agreement-changes.steps.ts`, `acceptance-tests/screenplay/finance/agreement-changes.ts`, and the existing finance step files where a wording joins a parameterised definition

- [ ] **Step 1:** Replace every pending definition in `finance-agreement-changes.planned.steps.ts` with a real, parameterised one. Fold the literal texts into Cucumber expressions: the replacement and add-on recorded, attempted and as preconditions; «… مختومه کرده باشد»; «… مختومه کند» and «… بازگشایی کند» with a reason; «آزادشده … تسویه‌شده آن … باقی‌مانده آن …»; the quoted refusals; the quoted page texts. Then delete the file.
- [ ] **Step 2:** Where a wording is also pending in another task's planned file (cheque decisions in `finance-cheques.planned.steps.ts`, the sales plan in `finance-sales-cash-plan.planned.steps.ts`), define it once. Keep it in the task that is built first, and leave no duplicate that would make a step ambiguous.
- [ ] **Step 3:** Map each quoted refusal to its problem type and status in the contract (Task 1). These are the unconverted invoice, the unresolved bounced cheque, the replaced pro-forma, the link refusals and the stale endings.
- [ ] **Step 4:** Run `make acceptance-tests/typecheck` and `make acceptance-tests/lint`. Expected: green, and no step undefined or ambiguous in a dry run of `specs/finance`.
- [ ] **Step 5:** Commit with Task 9's commit: `test(finance): changes of agreement`.
