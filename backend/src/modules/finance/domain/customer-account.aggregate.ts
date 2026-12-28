import { AggregateRoot, Identity } from '@framework/domain';

import {
  ObligationSnapshot,
  ReceiptSnapshot,
  SettledAmountSnapshot,
} from './events/account-snapshots';
import { AllocationUndone } from './events/allocation-undone.event';
import { ChequeAwaitingCollection } from './events/cheque-awaiting-collection.event';
import { ChequeReturnedToUnpaid } from './events/cheque-returned-to-unpaid.event';
import { CreditMoveUndone } from './events/credit-move-undone.event';
import { CreditSpendUndone } from './events/credit-spend-undone.event';
import { CreditSpent } from './events/credit-spent.event';
import { MovedToCredit } from './events/moved-to-credit.event';
import { OpeningCreditSet } from './events/opening-credit-set.event';
import { OpeningObligationSnapshot } from './events/opening-obligation-snapshot';
import { OpeningObligationUndone } from './events/opening-obligation-undone.event';
import { OpeningObligationsRecorded } from './events/opening-obligations-recorded.event';
import { ProformaMoneyFreed } from './events/proforma-money-freed.event';
import { ReceiptAllocated } from './events/receipt-allocated.event';
import { ReceiptAllocatedToSales } from './events/receipt-allocated-to-sales.event';
import { ReceiptSetAside } from './events/receipt-set-aside.event';
import { ReleaseUndone } from './events/release-undone.event';
import { ReturnDecided } from './events/return-decided.event';
import { ReturnDecisionUndone } from './events/return-decision-undone.event';
import { ReturnSnapshot } from './events/return-snapshot';
import { BouncedChequeUnused } from './exceptions/bounced-cheque-unused.exception';
import { ChequeAlreadyAwaiting } from './exceptions/cheque-already-awaiting.exception';
import { ChequeIsBounced } from './exceptions/cheque-is-bounced.exception';
import { ChequeNotBounced } from './exceptions/cheque-not-bounced.exception';
import { CreditAlreadySpent } from './exceptions/credit-already-spent.exception';
import { CreditBalanceExceeded } from './exceptions/credit-balance-exceeded.exception';
import { CreditBalanceNegative } from './exceptions/credit-balance-negative.exception';
import { CustomerAccountChanged } from './exceptions/customer-account-changed.exception';
import { InvoiceObligationNotFound } from './exceptions/invoice-obligation-not-found.exception';
import { InvoiceSettledFromAnotherAccount } from './exceptions/invoice-settled-from-another-account.exception';
import { ObligationAmountExceeded } from './exceptions/obligation-amount-exceeded.exception';
import { ObligationNotFirm } from './exceptions/obligation-not-firm.exception';
import { ObligationNotFound } from './exceptions/obligation-not-found.exception';
import { ObligationOfAnotherCustomer } from './exceptions/obligation-of-another-customer.exception';
import { ObligationSettled } from './exceptions/obligation-settled.exception';
import { OpeningObligationAlreadyUndone } from './exceptions/opening-obligation-already-undone.exception';
import { OpeningObligationAmountZero } from './exceptions/opening-obligation-amount-zero.exception';
import { OpeningObligationNotFound } from './exceptions/opening-obligation-not-found.exception';
import { ProformaChanged } from './exceptions/proforma-changed.exception';
import { ProformaNotApproved } from './exceptions/proforma-not-approved.exception';
import { ProformaSettledFromAnotherAccount } from './exceptions/proforma-settled-from-another-account.exception';
import { ReceiptAlreadySetAside } from './exceptions/receipt-already-set-aside.exception';
import { ReceiptAlreadyToSales } from './exceptions/receipt-already-to-sales.exception';
import { ReceiptAmountExceeded } from './exceptions/receipt-amount-exceeded.exception';
import { ReceiptHasSettlements } from './exceptions/receipt-has-settlements.exception';
import { ReceiptNotFound } from './exceptions/receipt-not-found.exception';
import { ReceiptNotToSales } from './exceptions/receipt-not-to-sales.exception';
import { ReturnAlreadyDecided } from './exceptions/return-already-decided.exception';
import { ReturnAmountChanged } from './exceptions/return-amount-changed.exception';
import { ReturnBeforeStart } from './exceptions/return-before-start.exception';
import { ReturnChequeUndecided } from './exceptions/return-cheque-undecided.exception';
import { ReturnDecisionNotFound } from './exceptions/return-decision-not-found.exception';
import { ReturnForecastAmountInvalid } from './exceptions/return-forecast-amount-invalid.exception';
import { ReturnForecastBeforeReturn } from './exceptions/return-forecast-before-return.exception';
import { ReturnInvoiceNotConverted } from './exceptions/return-invoice-not-converted.exception';
import { ReturnInvoiceWithoutTerms } from './exceptions/return-invoice-without-terms.exception';
import { ReturnNotFound } from './exceptions/return-not-found.exception';
import { ReturnReductionMismatch } from './exceptions/return-reduction-mismatch.exception';
import { ReturnedForecastConverted } from './exceptions/returned-forecast-converted.exception';
import { SalesInvoiceNotFound } from './exceptions/sales-invoice-not-found.exception';
import { SettlementAlreadyUndone } from './exceptions/settlement-already-undone.exception';
import { SettlementAmountZero } from './exceptions/settlement-amount-zero.exception';
import { SettlementNotFound } from './exceptions/settlement-not-found.exception';
import { SettlementProformaNotFound } from './exceptions/settlement-proforma-not-found.exception';
import {
  creditBalance,
  obligationSettled,
  ObligationSource,
  ReceiptAmounts,
  receiptAmounts,
  sameSource,
  SettledObligationRef,
  stillOwed,
} from './value/account-amounts';
import { AccountAction, AccountEntry } from './value/account-entry';
import {
  AccountActor,
  AccountSettlement,
  AccountSettlementKind,
  AccountSettlementView,
  StoredAccountSettlement,
  UndoableSettlementKind,
} from './value/account-settlement';
import { CalendarDate } from './value/calendar-date.vo';
import { ChequeBounce } from './value/cheque-standing';
import { StoredChequeWait } from './value/cheque-wait';
import {
  OPENING_OBLIGATION_TITLE,
  OpeningObligation,
  OpeningObligationView,
  openingSource,
  StoredOpeningObligation,
} from './value/opening-obligation';
import { FreedSettlement, ProformaEnding } from './value/proforma-ending';
import { bouncedChequeFlags } from './value/proforma-flags';
import { optionalReason, requiredReason } from './value/reason';
import { bounceOf, Receipt, receiptLabel } from './value/receipt';
import {
  ReturnDecision,
  ReturnDecisionFacts,
  ReturnDecisionRequest,
  ReturnDecisionUndoFacts,
  ReturnDecisionView,
  ReturnDocument,
  ReturnForecast,
  ReturnReduction,
  StoredReturnDecision,
} from './value/return-decision';
import { ReturnPart } from './value/return-part';
import {
  ActiveSettlement,
  SettledObligations,
} from './value/settled-obligations';
import {
  SettleableObligation,
  SettlementRow,
  SettlementTarget,
} from './value/settlement-target';
import {
  ReceiptState,
  StoredTriageDecision,
  TriageDecision,
  TriageDecisionKind,
  TriageDecisionView,
} from './value/triage-decision';

/** Who writes on an account, when, and the customer's name the sales data gives now (the audit entry's subject). */
export interface AccountWriteContext {
  readonly by: AccountActor;
  /** The framework clock's now. */
  readonly at: Date;
  readonly customerName: string | null;
}

/**
 * How an undo names what it concerns in its event, as the
 * sales data has it now: a receipt by reference (labelled by reference when
 * the sales data no longer holds it), an obligation by document and id.
 */
export interface AccountDescriber {
  receipt(reference: string): ReceiptSnapshot;
  obligation(obligation: SettledObligationRef): ObligationSnapshot;
}

export interface CustomerAccountState {
  readonly detailCode: string;
  /** In Rial, ≥ 0. */
  readonly openingCredit: bigint;
  /** The number of writes it has had. */
  readonly version: number;
  /** In the order they were made, active and undone alike. */
  readonly settlements: readonly StoredAccountSettlement[];
  /** What each receipt was decided to be for, in the order decided. */
  readonly triageDecisions: readonly StoredTriageDecision[];
  /** (Area 5) in the order they were made. */
  readonly chequeWaits: readonly StoredChequeWait[];
  /** (Area 7) in the order they were made, in force and undone alike; absent for none — settlements naming one left out are refused. */
  readonly returnDecisions?: readonly StoredReturnDecision[];
  /** In the order recorded, active and undone alike; absent for none — settlements and entries naming one left out are refused. */
  readonly openingObligations?: readonly StoredOpeningObligation[];
  /** Oldest first. */
  readonly entries: readonly AccountEntry[];
}

/** What an undo concerns: the receipts and obligations its event names. */
export interface SettlementConcern {
  readonly receipts: readonly string[];
  readonly obligations: readonly SettledObligationRef[];
}

/**
 * A customer's account in Cablan (area 4, design §6 approach A), keyed by
 * the customer's detail code: what each receipt was decided to be for, the
 * allocations of receipts to obligations, the moves of receipts' surplus to credit, the
 * credit spent on obligations and the opening credit — every settlement
 * undoable with a reason, never deleted (R7) — and its history. A customer
 * nobody has acted on has no record (`opened`); its first write creates one.
 *
 * A receipt is **pending** until the treasurer allocates it to sales or sets
 * it aside (receipt triage); its latest decision says which. Only what is
 * allocated to sales is allocated or moved to credit, and it can't be set
 * aside while anything active is taken from it: both sides of that rule are
 * here, so they commit under one version and one customer's lock.
 *
 * It keeps the two invariants of design §6 inside it: **no receipt is used
 * beyond its amount** (allocated + to credit ≤ the amount the sales data
 * reads now, checked at every write that takes from a receipt) and **the
 * credit balance never goes negative** (a spend, a move back, a lowered
 * opening credit). "No obligation settled beyond its amount" holds here too:
 * every settlement of a document's obligations comes from one account (a
 * row on a pro-forma or an invoice settled from another is refused) and an obligation's
 * amount never changes. Only active firm obligations of the customer's own
 * pro-formas and invoices are settled (R3, R5); methods are never enforced (R11).
 *
 * Every write first checks the version the user saw, then what it names,
 * then its amounts or reason — the order the HTTP contract pins — and a
 * refused write changes nothing and records nothing. Each write produces
 * one version, one history entry per row, and one event (so one audit entry).
 *
 * While a cheque's bounce is in force (area 5) nothing more is taken from
 * it, and what was already taken stands until the user decides: return it
 * to unpaid, or keep it awaiting collection.
 *
 * A sales return (area 7) is no receipt: a decision on one settles its
 * invoice's unpaid obligations and gives the customer credit for the rest,
 * through settlements of their own kinds that only that decision's undo
 * takes back, all together.
 *
 * What the customer owed from before finance's start is held here too, as
 * opening obligations: no document of the sales data stands behind one, and
 * only this account settles it.
 *
 * Voiding or closing a pro-forma (area 7b) gives back what had paid it as
 * credit, and closing releases what no invoice used of its prepayments: a
 * settlement that pays nothing, undone only by reopening the pro-forma.
 */
export class CustomerAccount extends AggregateRoot {
  private opening: bigint;
  private readonly settlementsSoFar: AccountSettlement[];
  private readonly loadedSettlements: number;
  private readonly triageSoFar: TriageDecision[];
  private readonly loadedTriage: number;
  private readonly waitsSoFar: StoredChequeWait[];
  private readonly loadedWaits: number;
  private readonly decisionsSoFar: ReturnDecision[];
  private readonly loadedDecisions: number;
  private readonly openingsSoFar: OpeningObligation[];
  private readonly loadedOpenings: number;
  private readonly entriesSoFar: AccountEntry[];
  private readonly loadedEntries: number;
  private readonly versionAtLoad: number;
  private currentVersion: number;

  private constructor(state: CustomerAccountState) {
    super(Identity.fromString(state.detailCode));
    this.opening = state.openingCredit;
    this.settlementsSoFar = state.settlements.map((stored) =>
      AccountSettlement.fromPersistence(stored),
    );
    this.loadedSettlements = state.settlements.length;
    this.triageSoFar = state.triageDecisions.map((stored) =>
      TriageDecision.fromPersistence(stored),
    );
    this.loadedTriage = state.triageDecisions.length;
    this.waitsSoFar = [...state.chequeWaits];
    this.loadedWaits = state.chequeWaits.length;
    const decisions = state.returnDecisions ?? [];
    this.decisionsSoFar = decisions.map((stored) =>
      ReturnDecision.fromPersistence(stored),
    );
    this.loadedDecisions = decisions.length;
    const openings = state.openingObligations ?? [];
    this.openingsSoFar = openings.map((stored) =>
      OpeningObligation.fromPersistence(stored),
    );
    this.loadedOpenings = openings.length;
    this.entriesSoFar = [...state.entries];
    this.loadedEntries = state.entries.length;
    this.versionAtLoad = state.version;
    this.currentVersion = this.versionAtLoad;
  }

  /** The account of a customer nobody has acted on: version 0, no opening credit. */
  static opened(detailCode: string): CustomerAccount {
    return new CustomerAccount({
      detailCode,
      openingCredit: 0n,
      version: 0,
      settlements: [],
      triageDecisions: [],
      chequeWaits: [],
      entries: [],
    });
  }

  /**
   * A stored account, refused loudly (a plain `Error`, so a 500) when it
   * breaks what every write leaves: an opening credit or a credit balance
   * below 0, a receipt decided alike twice in a row or used while not
   * allocated to sales, a return decision whose
   * settlements are not what it applied, an opening obligation of an amount
   * not above 0, settled beyond it or undone while settled, a settlement or
   * entry naming one it does not hold, or history entries of a version
   * other than writes it has had. `entries` may be left out (`[]`)
   * by a read that needs no history — the customer list's totals.
   */
  static fromPersistence(state: CustomerAccountState): CustomerAccount {
    const account = new CustomerAccount(state);
    const record = `Customer account ${state.detailCode}`;
    if (state.openingCredit < 0n) {
      throw new Error(`${record} has a negative opening credit`);
    }
    if (account.creditBalance() < 0n) {
      throw new Error(`${record} has a negative credit balance`);
    }
    const latest = Math.max(0, ...state.entries.map((entry) => entry.version));
    if (state.entries.length > 0 && latest !== state.version) {
      throw new Error(
        `${record} is at version ${state.version} but its history at ${latest}`,
      );
    }
    account.assertTriageConsistent();
    account.assertReturnDecisionsConsistent();
    account.assertOpeningObligationsConsistent();
    return account;
  }

  detailCode(): string {
    return this.id.asString();
  }

  /** The number of writes: 0 while nobody has acted on the account. */
  version(): number {
    return this.currentVersion;
  }

  /** The version the account had when it was loaded — what a save's conditional write expects. */
  loadedVersion(): number {
    return this.versionAtLoad;
  }

  /** In Rial. */
  openingCredit(): bigint {
    return this.opening;
  }

  /** Design §5.2: the opening credit, plus the active moves in and credit from returns, less the active spends. */
  creditBalance(): bigint {
    return creditBalance(this.opening, this.settlementsSoFar);
  }

  /** In the order they were made, active and undone alike — frozen copies. */
  settlements(): readonly AccountSettlementView[] {
    return this.settlementsSoFar.map((settlement) => settlement.view());
  }

  /** The settlements not undone, in the order they were made — frozen copies. */
  activeSettlements(): readonly AccountSettlementView[] {
    return this.settlementsSoFar
      .filter((settlement) => settlement.active)
      .map((settlement) => settlement.view());
  }

  /** Its active settlements of obligations, as `SettledObligations` reads them: not what only moves credit. */
  activeObligationSettlements(): ActiveSettlement[] {
    return this.activeSettlements().flatMap((settlement) => {
      const { kind, obligation, receiptReference } = settlement;
      if (kind === 'credit-move' || kind === 'return-credit') return [];
      return [
        {
          id: settlement.id,
          kind,
          accountDetailCode: this.detailCode(),
          source: obligation!.source,
          obligationId: obligation!.obligationId,
          amount: settlement.amount,
          receiptReference,
          awaitedBounces:
            receiptReference === null
              ? []
              : this.awaitedBounces(receiptReference),
          returnDecisionId: settlement.returnDecisionId,
          at: settlement.at,
        },
      ];
    });
  }

  /** What each receipt was decided to be for, in the order decided — frozen copies. */
  triageDecisions(): readonly TriageDecisionView[] {
    return this.triageSoFar.map((decision) => decision.view());
  }

  /** The decisions on one receipt, oldest first — frozen copies. */
  decisionsOf(receiptReference: string): readonly TriageDecisionView[] {
    return this.triageSoFar
      .filter((decision) => decision.receiptReference === receiptReference)
      .map((decision) => decision.view());
  }

  /** Its latest decision's kind on this account; `pending` when it has none. */
  receiptStateOf(receiptReference: string): ReceiptState {
    return (
      this.triageSoFar.findLast(
        (decision) => decision.receiptReference === receiptReference,
      )?.kind ?? 'pending'
    );
  }

  /** (Area 5) every wait for a bounced cheque's collection, in the order they were made. */
  chequeWaits(): readonly StoredChequeWait[] {
    return [...this.waitsSoFar];
  }

  /** The bounces of the cheque it awaits the collection of, by reference. */
  awaitedBounces(receiptReference: string): string[] {
    return this.waitsSoFar
      .filter((wait) => wait.receiptReference === receiptReference)
      .map((wait) => wait.bounceReference);
  }

  /** Whether the cheque is awaiting collection for that bounce — an earlier bounce's wait does not count. */
  isAwaiting(receiptReference: string, bounceReference: string): boolean {
    return this.awaitedBounces(receiptReference).includes(bounceReference);
  }

  /** Oldest first. */
  entries(): readonly AccountEntry[] {
    return [...this.entriesSoFar];
  }

  /**
   * Whether anything but the treasurer's triage was ever done on it: a record
   * the triage alone made says nothing to sales. Told without the entries,
   * which the list's reads leave out: a settlement, or more writes than the
   * triage's (the migration gave a receipt's decision its settlement's version).
   */
  hasSalesWrites(): boolean {
    const triaged = new Set(this.triageDecisions().map((each) => each.version));
    return (
      this.settlementsSoFar.length > 0 || this.currentVersion > triaged.size
    );
  }

  /** What the customer owed from before finance's start, in the order recorded, active and undone alike — frozen copies. */
  openingObligations(): readonly OpeningObligationView[] {
    return this.openingsSoFar.map((each) => each.view());
  }

  /** The opening obligations not undone — frozen copies. */
  activeOpeningObligations(): readonly OpeningObligationView[] {
    return this.openingObligations().filter((each) => each.active);
  }

  /**
   * The opening obligation as a settlement needs it, for a write made under
   * the customer's lock, or `null` when the account has no such one. Only
   * this account settles it, so its own settlements are all there is to read.
   */
  openingTarget(obligationId: string): SettleableObligation | null {
    const opening = this.openingOf(obligationId);
    if (opening === null) return null;
    const source = openingSource(this.detailCode());
    return {
      source,
      documentNumber: null,
      obligationId,
      title: OPENING_OBLIGATION_TITLE,
      kind: 'firm',
      active: opening.active,
      amount: opening.amount,
      customerDetailCode: this.detailCode(),
      settled: SettledObligations.underLock(
        this.activeObligationSettlements().filter(
          (settlement) =>
            settlement.obligationId === obligationId &&
            sameSource(settlement.source, source),
        ),
      ),
    };
  }

  /** (Area 7) in the order they were made, in force and undone alike — frozen copies. */
  returnDecisions(): readonly ReturnDecisionView[] {
    return this.decisionsSoFar.map((each) => each.view(this.detailCode()));
  }

  /**
   * What an undo of the settlement of `kind` with this id concerns — its
   * receipt and its obligation, for its event to name — or `null` when the
   * account has no such settlement (the undo then refuses it).
   */
  concernedBy(
    kind: UndoableSettlementKind,
    settlementId: string,
  ): SettlementConcern | null {
    const settlement = this.settlementOf(kind, settlementId);
    if (settlement === null) return null;
    return {
      receipts:
        settlement.receiptReference === null
          ? []
          : [settlement.receiptReference],
      obligations:
        settlement.obligation === null ? [] : [{ ...settlement.obligation }],
    };
  }

  /** What returning the cheque to unpaid concerns: it, and the obligations its active allocations settle. */
  concernedByReturnOf(receiptReference: string): SettlementConcern {
    return {
      receipts: [receiptReference],
      obligations: this.activeFrom(receiptReference).flatMap((settlement) =>
        settlement.obligation === null ? [] : [{ ...settlement.obligation }],
      ),
    };
  }

  /**
   * Design §5.2 for a receipt whose amount the sales data reads now
   * (`null`: it no longer holds it); `bounced` when its bounce is in force.
   */
  receiptAmounts(
    receiptReference: string,
    amount: bigint | null,
    bounced: boolean,
  ): ReceiptAmounts {
    return receiptAmounts(
      receiptReference,
      amount,
      this.settlementsSoFar,
      bounced,
    );
  }

  /** What this account settled of an obligation: its active allocations and credit spends, and what returns took off it. */
  settledOn(obligation: SettledObligationRef): bigint {
    return obligationSettled(obligation, this.settlementsSoFar);
  }

  /** The settlements made since the account was loaded — what a save inserts. */
  settlementsSinceLoad(): readonly AccountSettlementView[] {
    return this.settlementsSoFar
      .slice(this.loadedSettlements)
      .map((settlement) => settlement.view());
  }

  /** The loaded settlements a write since then undid — what a save updates. */
  settlementsUndoneSinceLoad(): readonly AccountSettlementView[] {
    return this.settlementsSoFar
      .slice(0, this.loadedSettlements)
      .filter(
        (settlement) =>
          settlement.undo !== null &&
          settlement.undo.version > this.versionAtLoad,
      )
      .map((settlement) => settlement.view());
  }

  /** The triage decisions made since the account was loaded — what a save inserts. */
  decisionsSinceLoad(): readonly TriageDecisionView[] {
    return this.triageDecisions().slice(this.loadedTriage);
  }

  /** The cheque waits made since the account was loaded — what a save inserts. */
  chequeWaitsSinceLoad(): readonly StoredChequeWait[] {
    return this.waitsSoFar.slice(this.loadedWaits);
  }

  /** The return decisions made since the account was loaded — what a save inserts. */
  returnDecisionsSinceLoad(): readonly ReturnDecisionView[] {
    return this.returnDecisions().slice(this.loadedDecisions);
  }

  /** The loaded return decisions a write since then undid — what a save updates. */
  returnDecisionsUndoneSinceLoad(): readonly ReturnDecisionView[] {
    return this.returnDecisions()
      .slice(0, this.loadedDecisions)
      .filter(({ undo }) => undo !== null && undo.version > this.versionAtLoad);
  }

  /** The opening obligations recorded since the account was loaded — what a save inserts. */
  openingObligationsSinceLoad(): readonly OpeningObligationView[] {
    return this.openingObligations().slice(this.loadedOpenings);
  }

  /** The loaded opening obligations a write since then undid — what a save updates. */
  openingObligationsUndoneSinceLoad(): readonly OpeningObligationView[] {
    return this.openingObligations()
      .slice(0, this.loadedOpenings)
      .filter(({ undo }) => undo !== null && undo.version > this.versionAtLoad);
  }

  /** The history entries written since the account was loaded, oldest first — what a save appends. */
  entriesSinceLoad(): readonly AccountEntry[] {
    return this.entriesSoFar.slice(this.loadedEntries);
  }

  /**
   * Allocates `receipt` (the customer's receipt `receiptReference` as the
   * sales data holds it now, `null` when it holds no such receipt of this
   * customer) to the rows' obligations (design R3), checked in the
   * contract's order: the version, the receipt, allocated to sales, not bounced, each row
   * (`assertSettleable`), the amounts above 0, their total within what the
   * receipt has unallocated, then each obligation's rows within what it
   * still owes.
   */
  allocate(
    expectedVersion: number,
    receiptReference: string,
    receipt: Receipt | null,
    rows: readonly SettlementRow[],
    context: AccountWriteContext,
  ): void {
    this.assertVersion(expectedVersion);
    const found = this.assertOwnReceipt(receiptReference, receipt);
    this.assertToSales(receiptReference);
    this.assertNotBounced(found);
    const targets = rows.map((row) => this.assertSettleable(row));
    this.assertAmountsAboveZero(rows.map((row) => row.amount));
    const total = sumOf(rows.map((row) => row.amount));
    if (
      total >
      this.receiptAmounts(receiptReference, found.amount, false).unallocated
    ) {
      throw new ReceiptAmountExceeded(this.detailCode(), receiptReference);
    }
    this.assertWithinStillOwed(targets, rows);
    const version = this.nextVersion();
    for (const [index, row] of rows.entries()) {
      this.settle(
        'allocation',
        receiptReference,
        refOf(targets[index]),
        row.amount,
        'allocate',
        version,
        context,
      );
    }
    this.recordThat(
      new ReceiptAllocated(
        this.detailCode(),
        context.customerName,
        snapshotOf(found),
        rows.map((row, index) => amountSnapshot(targets[index], row.amount)),
      ),
    );
  }

  /**
   * Moves `amount` of `receipt` to the customer's credit (design R4):
   * the version, the receipt, allocated to sales, not bounced, the amount above 0 and within
   * what the receipt has unallocated.
   */
  moveToCredit(
    expectedVersion: number,
    receiptReference: string,
    receipt: Receipt | null,
    amount: bigint,
    context: AccountWriteContext,
  ): void {
    this.assertVersion(expectedVersion);
    const found = this.assertOwnReceipt(receiptReference, receipt);
    this.assertToSales(receiptReference);
    this.assertNotBounced(found);
    this.assertAmountsAboveZero([amount]);
    if (
      amount >
      this.receiptAmounts(receiptReference, found.amount, false).unallocated
    ) {
      throw new ReceiptAmountExceeded(this.detailCode(), receiptReference);
    }
    this.settle(
      'credit-move',
      receiptReference,
      null,
      amount,
      'move-to-credit',
      this.nextVersion(),
      context,
    );
    this.recordThat(
      new MovedToCredit(
        this.detailCode(),
        context.customerName,
        snapshotOf(found),
        amount.toString(),
      ),
    );
  }

  /**
   * Spends the customer's credit on the rows' obligations (design R4): the
   * version, each row, the amounts above 0, their total within the credit
   * balance, then each obligation's rows within what it still owes.
   */
  spendCredit(
    expectedVersion: number,
    rows: readonly SettlementRow[],
    context: AccountWriteContext,
  ): void {
    this.assertVersion(expectedVersion);
    const targets = rows.map((row) => this.assertSettleable(row));
    this.assertAmountsAboveZero(rows.map((row) => row.amount));
    if (sumOf(rows.map((row) => row.amount)) > this.creditBalance()) {
      throw new CreditBalanceExceeded(this.detailCode());
    }
    this.assertWithinStillOwed(targets, rows);
    const version = this.nextVersion();
    for (const [index, row] of rows.entries()) {
      this.settle(
        'credit-spend',
        null,
        refOf(targets[index]),
        row.amount,
        'spend-credit',
        version,
        context,
      );
    }
    this.recordThat(
      new CreditSpent(
        this.detailCode(),
        context.customerName,
        rows.map((row, index) => amountSnapshot(targets[index], row.amount)),
      ),
    );
  }

  /**
   * Undoes the account's settlement of `kind` with this id, with a reason
   * (design R7): the version, the settlement, not undone already, the
   * reason, then — moving credit back to its receipt — the credit balance
   * now holding its amount (`credit-already-spent`). Kept, marked undone.
   * A return decision's settlements are never undone here (`undoReturn`).
   */
  undoSettlement(
    expectedVersion: number,
    kind: UndoableSettlementKind,
    settlementId: string,
    reason: string | null,
    context: AccountWriteContext,
    describer: AccountDescriber,
  ): void {
    this.assertVersion(expectedVersion);
    const settlement = this.settlementOf(kind, settlementId);
    if (settlement === null) {
      throw new SettlementNotFound(this.detailCode(), settlementId);
    }
    if (!settlement.active) {
      throw new SettlementAlreadyUndone(this.detailCode(), settlementId);
    }
    const given = requiredReason(reason, this.detailCode());
    if (kind === 'credit-move' && settlement.amount > this.creditBalance()) {
      throw new CreditAlreadySpent(this.detailCode(), settlementId);
    }
    this.undo(settlement, this.nextVersion(), given, context);
    this.recordThat(this.undoneEvent(settlement, given, context, describer));
  }

  /**
   * Allocates `receipt` to sales («تخصیص به فروش»): the version, the receipt,
   * not to sales already, then — only from set aside — the reason. From
   * pending a reason isn't asked for, and is kept when given.
   */
  allocateToSales(
    expectedVersion: number,
    receiptReference: string,
    receipt: Receipt | null,
    reason: string | null,
    context: AccountWriteContext,
  ): void {
    this.assertVersion(expectedVersion);
    const found = this.assertOwnReceipt(receiptReference, receipt);
    const from = this.receiptStateOf(receiptReference);
    if (from === 'to-sales') {
      throw new ReceiptAlreadyToSales(this.detailCode(), receiptReference);
    }
    const given =
      from === 'set-aside'
        ? requiredReason(reason, this.detailCode())
        : optionalReason(reason);
    this.decide('to-sales', receiptReference, given, context);
    this.recordThat(
      new ReceiptAllocatedToSales(
        this.detailCode(),
        context.customerName,
        given,
        snapshotOf(found),
        from,
      ),
    );
  }

  /**
   * Sets `receipt` aside («کنار گذاشتن»), with a reason: the version, the
   * receipt, not set aside already, nothing active allocated or moved to
   * credit from it, then the reason.
   */
  setAsideReceipt(
    expectedVersion: number,
    receiptReference: string,
    receipt: Receipt | null,
    reason: string | null,
    context: AccountWriteContext,
  ): void {
    this.assertVersion(expectedVersion);
    const found = this.assertOwnReceipt(receiptReference, receipt);
    const from = this.receiptStateOf(receiptReference);
    if (from === 'set-aside') {
      throw new ReceiptAlreadySetAside(this.detailCode(), receiptReference);
    }
    if (this.activeFrom(receiptReference).length > 0) {
      throw new ReceiptHasSettlements(this.detailCode(), receiptReference);
    }
    const given = requiredReason(reason, this.detailCode());
    this.decide('set-aside', receiptReference, given, context);
    this.recordThat(
      new ReceiptSetAside(
        this.detailCode(),
        context.customerName,
        given,
        snapshotOf(found),
        from,
      ),
    );
  }

  /**
   * Sets the opening credit (design R8, the System Admin's — the caller's
   * to check), with a reason: the version, the reason, then the balance it
   * leaves — never below 0, so it is never lowered below what is spent of it.
   * `amount` ≥ 0 (the DTO refuses less first; a plain `Error` here).
   */
  setOpeningCredit(
    expectedVersion: number,
    amount: bigint,
    reason: string | null,
    context: AccountWriteContext,
  ): void {
    if (amount < 0n) {
      throw new Error(`An opening credit is ≥ 0 Rials, not ${amount}`);
    }
    this.assertVersion(expectedVersion);
    const given = requiredReason(reason, this.detailCode());
    if (this.creditBalance() - this.opening + amount < 0n) {
      throw new CreditBalanceNegative(this.detailCode());
    }
    const before = this.opening;
    this.opening = amount;
    this.note(
      'set-opening-credit',
      this.nextVersion(),
      given,
      amount,
      null,
      context,
    );
    this.recordThat(
      new OpeningCreditSet(
        this.detailCode(),
        context.customerName,
        given,
        before.toString(),
        amount.toString(),
      ),
    );
  }

  /**
   * Records what the customer owed from before finance's start (the System
   * Admin's — the caller's to check), with a reason: the version, the reason,
   * then every amount above 0. Each row is an active firm obligation of its
   * own, all made by one write. No rows is a plain `Error` (the DTO refuses
   * that first).
   */
  recordOpeningObligations(
    expectedVersion: number,
    rows: readonly { amount: bigint; dueDate: CalendarDate }[],
    reason: string | null,
    context: AccountWriteContext,
  ): void {
    if (rows.length === 0) {
      throw new Error('Opening obligations are recorded by one row or more');
    }
    this.assertVersion(expectedVersion);
    const given = requiredReason(reason, this.detailCode());
    if (rows.some((row) => row.amount <= 0n)) {
      throw new OpeningObligationAmountZero(this.detailCode());
    }
    const { by, at } = context;
    const version = this.nextVersion();
    const made = rows.map((row) =>
      OpeningObligation.made(row.amount, row.dueDate, {
        by,
        at,
        reason: given,
        version,
      }),
    );
    for (const opening of made) {
      this.openingsSoFar.push(opening);
      this.noteOpening(
        'record-opening-obligation',
        opening,
        version,
        given,
        context,
      );
    }
    this.recordThat(
      new OpeningObligationsRecorded(
        this.detailCode(),
        context.customerName,
        given,
        made.map((opening) => openingSnapshot(opening)),
      ),
    );
  }

  /**
   * Undoes an opening obligation recorded by mistake, with a reason: the
   * version, the obligation, not undone already, the reason, then nothing
   * settling it (`obligation-settled`). Kept, marked undone.
   */
  undoOpeningObligation(
    expectedVersion: number,
    openingObligationId: string,
    reason: string | null,
    context: AccountWriteContext,
  ): void {
    this.assertVersion(expectedVersion);
    const opening = this.openingOf(openingObligationId);
    if (opening === null) {
      throw new OpeningObligationNotFound(
        this.detailCode(),
        openingObligationId,
      );
    }
    if (!opening.active) {
      throw new OpeningObligationAlreadyUndone(
        this.detailCode(),
        openingObligationId,
      );
    }
    const given = requiredReason(reason, this.detailCode());
    if (this.settledOnOpening(openingObligationId) > 0n) {
      throw new ObligationSettled(this.detailCode(), [
        { termTitle: OPENING_OBLIGATION_TITLE, invoiceReference: null },
      ]);
    }
    const { by, at } = context;
    const version = this.nextVersion();
    opening.markUndone({ by, at, reason: given, version });
    this.noteOpening(
      'undo-opening-obligation',
      opening,
      version,
      given,
      context,
    );
    this.recordThat(
      new OpeningObligationUndone(
        this.detailCode(),
        context.customerName,
        given,
        openingSnapshot(opening),
      ),
    );
  }

  /**
   * Returns a bounced cheque to unpaid (area 5): every active allocation
   * from it and move to credit of it undone in one write, with one reason.
   * Checked first, so a refusal changes nothing: the version, the receipt,
   * its bounce in force, something active from it, the reason, then the
   * credit balance now holding all it moved to credit
   * (`credit-already-spent`). Allowed while it awaits collection too.
   */
  returnChequeToUnpaid(
    expectedVersion: number,
    receiptReference: string,
    receipt: Receipt | null,
    reason: string | null,
    describer: AccountDescriber,
    context: AccountWriteContext,
  ): void {
    this.assertVersion(expectedVersion);
    const found = this.assertOwnReceipt(receiptReference, receipt);
    this.assertBounced(found);
    const undone = this.assertUsed(receiptReference);
    const given = requiredReason(reason, this.detailCode());
    const creditMoves = undone.filter((each) => each.kind === 'credit-move');
    const credit = sumOf(creditMoves.map((each) => each.amount));
    if (credit > this.creditBalance()) {
      throw new CreditAlreadySpent(this.detailCode(), receiptReference);
    }
    const version = this.nextVersion();
    this.note('return-cheque', version, given, null, receiptReference, context);
    for (const settlement of undone) {
      this.undo(settlement, version, given, context);
    }
    this.recordThat(
      new ChequeReturnedToUnpaid(
        this.detailCode(),
        context.customerName,
        given,
        snapshotOf(found),
        undone
          .filter((each) => each.kind === 'allocation')
          .map((each) => ({
            ...describer.obligation(each.obligation!),
            amount: each.amount.toString(),
          })),
        creditMoves.length === 0 ? null : credit.toString(),
      ),
    );
  }

  /**
   * Keeps what a bounced cheque settled while it is collected again (area
   * 5), with a reason: the version, the receipt, its bounce in force,
   * something active from it, not awaiting for this bounce already, then
   * the reason. Another bounce asks again.
   */
  awaitCheque(
    expectedVersion: number,
    receiptReference: string,
    receipt: Receipt | null,
    reason: string | null,
    context: AccountWriteContext,
  ): void {
    this.assertVersion(expectedVersion);
    const found = this.assertOwnReceipt(receiptReference, receipt);
    const bounce = this.assertBounced(found);
    this.assertUsed(receiptReference);
    if (this.isAwaiting(receiptReference, bounce.reference)) {
      throw new ChequeAlreadyAwaiting(this.detailCode(), receiptReference);
    }
    const given = requiredReason(reason, this.detailCode());
    const version = this.nextVersion();
    this.waitsSoFar.push(
      Object.freeze({
        id: Identity.new().asString(),
        receiptReference,
        bounceReference: bounce.reference,
        act: { by: context.by, at: context.at, reason: given, version },
      }),
    );
    this.note('await-cheque', version, given, null, receiptReference, context);
    this.recordThat(
      new ChequeAwaitingCollection(
        this.detailCode(),
        context.customerName,
        given,
        snapshotOf(found),
      ),
    );
  }

  /**
   * Decides what a sales return does (area 7, design §5.3), as one write:
   * what each row takes off an obligation of its invoice settles it, and
   * the rest of the return goes to the customer's credit — together always
   * the return exactly. Checked in the contract's order: the version; the
   * part, this customer's from the start date on; its amount as the user
   * saw it; not decided already; its invoice from the start date on; that
   * invoice converted, or with terms; the document this customer's and
   * settled from no other account; no bounced cheque on the invoice
   * undecided; each row on an obligation of the invoice, above 0 and within
   * what it still owes; the rows adding up to all the return can take off;
   * then what goes back to forecast. The forecast itself is the
   * pro-forma's to make (`ProformaStatus.putBackIntoForecast`), in the same
   * transaction.
   */
  decideReturn(
    expectedVersion: number,
    request: ReturnDecisionRequest,
    found: ReturnDecisionFacts,
    context: AccountWriteContext,
  ): ReturnDecisionView {
    this.assertVersion(expectedVersion);
    const part = this.assertOwnReturn(request.partReference, found);
    if (part.amount !== request.expectedAmount) {
      throw new ReturnAmountChanged(part.reference);
    }
    if (this.decisionInForceOn(part.reference) !== null) {
      throw new ReturnAlreadyDecided(part.reference);
    }
    const { invoice } = part;
    if (invoice === null || !found.start.includes(invoice.date)) {
      throw new ReturnBeforeStart(part.reference);
    }
    const document = this.assertReturnable(part, invoice.reference, found);
    const targets = this.assertReductions(document, request.rows);
    const reduction = this.requiredReduction(part, document);
    if (sumOf(request.rows.map((row) => row.amount)) !== reduction) {
      throw new ReturnReductionMismatch(part.reference, reduction);
    }
    const forecast = assertForecast(part, invoice.reference, request, found);

    const version = this.nextVersion();
    const { by, at, customerName } = context;
    const credit = part.amount - reduction;
    const decision = ReturnDecision.made({
      partReference: part.reference,
      invoiceReference: invoice.reference,
      proformaReference: part.proforma?.reference ?? null,
      amount: part.amount,
      reduction,
      credit,
      forecast,
      by,
      at,
      version,
    });
    this.decisionsSoFar.push(decision);
    const made = { by, at, version, returnDecisionId: decision.id.asString() };
    for (const [index, row] of request.rows.entries()) {
      this.settlementsSoFar.push(
        AccountSettlement.made({
          ...made,
          kind: 'return',
          receiptReference: null,
          obligation: {
            source: document.source,
            obligationId: targets[index].obligationId,
          },
          amount: row.amount,
        }),
      );
    }
    if (credit > 0n) {
      this.settlementsSoFar.push(
        AccountSettlement.made({
          ...made,
          kind: 'return-credit',
          receiptReference: null,
          obligation: null,
          amount: credit,
        }),
      );
    }
    this.noteReturn('decide-return', decision, version, null, context);
    this.recordThat(
      new ReturnDecided(
        this.detailCode(),
        customerName,
        returnSnapshot(decision, part),
        request.rows.map((row, index) => ({
          source: document.source,
          documentNumber: document.documentNumber,
          title: targets[index].title,
          amount: row.amount.toString(),
        })),
        credit > 0n ? credit.toString() : null,
        forecast === null
          ? null
          : {
              amount: forecast.amount.toString(),
              date: forecast.date.asString(),
            },
      ),
    );
    return decision.view(this.detailCode());
  }

  /**
   * Undoes a return decision whole, with a reason (area 7, design §5.4):
   * the version, the decision, not undone already, its pro-forma at the
   * version the user saw (only when it made a forecast), the reason, the
   * credit balance still holding the credit it brought, then its forecast
   * not converted. The sales data need not hold the return any more. Kept,
   * marked undone; the return may be decided again.
   */
  undoReturn(
    expectedVersion: number,
    decisionId: string,
    reason: string | null,
    found: ReturnDecisionUndoFacts,
    context: AccountWriteContext,
  ): ReturnDecisionView {
    this.assertVersion(expectedVersion);
    const decision = this.decisionsSoFar.find(
      (each) => each.id.asString() === decisionId,
    );
    if (decision === undefined) {
      throw new ReturnDecisionNotFound(this.detailCode(), decisionId);
    }
    if (!decision.inForce) {
      throw new SettlementAlreadyUndone(this.detailCode(), decisionId);
    }
    const { proformaReference, forecast, credit } = decision.fields;
    if (forecast !== null) {
      if (found.proforma === null) {
        throw new Error(
          `Return decision ${decisionId} is undone without its pro-forma ${proformaReference}`,
        );
      }
      if (found.proforma.expectedVersion !== found.proforma.version) {
        throw new ProformaChanged(proformaReference!);
      }
    }
    const given = requiredReason(reason, this.detailCode());
    if (credit > this.creditBalance()) {
      throw new CreditAlreadySpent(this.detailCode(), decisionId);
    }
    if (forecast !== null && found.forecastConverted) {
      throw new ReturnedForecastConverted(decisionId);
    }

    const version = this.nextVersion();
    const undo = { by: context.by, at: context.at, reason: given, version };
    for (const settlement of this.settlementsSoFar) {
      if (settlement.active && settlement.returnDecisionId === decisionId) {
        settlement.markUndone(undo);
      }
    }
    decision.markUndone(undo);
    this.noteReturn('undo-return', decision, version, given, context);
    this.recordThat(
      new ReturnDecisionUndone(
        this.detailCode(),
        context.customerName,
        given,
        returnSnapshot(decision, found.part),
      ),
    );
    return decision.view(this.detailCode());
  }

  /**
   * Applies a pro-forma's void or close to the account (area 7b, design
   * §5.1–§5.2), as one write: each payment `ending` frees is undone and made
   * again at what stays of it, a receipt's freed part moves to credit from
   * that same receipt — a credit spend's is back by its undo alone — and
   * what is released settles its prepayment. No version is expected: the
   * caller holds the customer's lock, under which `ending` was worked out.
   * An `ending` that is blocked, does nothing, or frees what this account
   * does not hold is the caller's mistake (a plain `Error`).
   */
  freeProforma(
    proformaReference: string,
    ending: ProformaEnding,
    reason: string,
    context: AccountWriteContext,
    proformaNumber: string | null,
  ): void {
    if (ending.blockedBy !== null || ending.rows.length === 0) {
      throw new Error(`Pro-forma ${proformaReference} has nothing to free`);
    }
    const freed = ending.freed.map((each) => ({
      settlement: this.paymentOf(proformaReference, each),
      amount: each.freed,
    }));
    const given = requiredReason(reason, this.detailCode());
    const version = this.nextVersion();
    this.entriesSoFar.push({
      action: 'free-proforma',
      by: context.by,
      at: context.at,
      version,
      reason: given,
      amount: ending.toCredit,
      receiptReference: null,
      obligation: null,
      settlementId: null,
      proformaReference,
    });
    for (const { settlement, amount } of freed) {
      this.freePayment(settlement, amount, version, given, context);
    }
    const source: ObligationSource = {
      document: 'proforma',
      reference: proformaReference,
    };
    for (const { obligationId, released } of ending.rows) {
      if (released === 0n) continue;
      this.settle(
        'release',
        null,
        { source, obligationId },
        released,
        'free-proforma',
        version,
        context,
      );
    }
    this.recordThat(
      new ProformaMoneyFreed(
        this.detailCode(),
        context.customerName,
        given,
        { reference: proformaReference, number: proformaNumber },
        amountOrNull(ending.toCredit),
        amountOrNull(ending.released),
      ),
    );
  }

  /**
   * Undoes what closing the pro-forma released (area 7b, design §5.3), when
   * it is reopened: the whole prepayment is owed again, and the credit stays
   * where it is. `false`, and nothing written, when it has none. No version
   * is expected, as for `freeProforma`.
   */
  undoReleases(
    proformaReference: string,
    reason: string,
    context: AccountWriteContext,
    proformaNumber: string | null,
  ): boolean {
    const releases = this.settlementsSoFar.filter(
      ({ active, kind, obligation }) =>
        active &&
        kind === 'release' &&
        obligation?.source.reference === proformaReference,
    );
    if (releases.length === 0) return false;
    const given = requiredReason(reason, this.detailCode());
    const version = this.nextVersion();
    for (const release of releases) {
      this.undo(release, version, given, context);
    }
    this.recordThat(
      new ReleaseUndone(
        this.detailCode(),
        context.customerName,
        given,
        { reference: proformaReference, number: proformaNumber },
        sumOf(releases.map((each) => each.amount)).toString(),
      ),
    );
    return true;
  }

  /** The active payment an ending frees, as this account holds it. */
  private paymentOf(
    proformaReference: string,
    { settlement: { id }, freed }: FreedSettlement,
  ): AccountSettlement {
    const own = this.settlementsSoFar.find((each) => each.id.asString() === id);
    if (
      own === undefined ||
      !own.active ||
      (own.kind !== 'allocation' && own.kind !== 'credit-spend') ||
      own.obligation?.source.document !== 'proforma' ||
      own.obligation.source.reference !== proformaReference ||
      freed <= 0n ||
      freed > own.amount
    ) {
      throw new Error(
        `Settlement ${id} is not an active payment of ${proformaReference} on account ${this.detailCode()} to free ${freed} Rials of`,
      );
    }
    return own;
  }

  /** Undoes `settlement`, made again at what stays of it; a receipt's freed part goes to credit. */
  private freePayment(
    settlement: AccountSettlement,
    freed: bigint,
    version: number,
    reason: string,
    context: AccountWriteContext,
  ): void {
    const { kind, receiptReference, obligation, amount } = settlement;
    this.undo(settlement, version, reason, context);
    if (freed < amount) {
      this.settle(
        kind,
        receiptReference,
        obligation,
        amount - freed,
        kind === 'allocation' ? 'allocate' : 'spend-credit',
        version,
        context,
      );
    }
    if (receiptReference !== null) {
      this.settle(
        'credit-move',
        receiptReference,
        null,
        freed,
        'move-to-credit',
        version,
        context,
      );
    }
  }

  private assertVersion(expectedVersion: number): void {
    if (expectedVersion !== this.currentVersion) {
      throw new CustomerAccountChanged(this.detailCode());
    }
  }

  private openingOf(openingObligationId: string): OpeningObligation | null {
    return (
      this.openingsSoFar.find(
        (each) => each.id.asString() === openingObligationId,
      ) ?? null
    );
  }

  private settledOnOpening(obligationId: string): bigint {
    return this.settledOn({
      source: openingSource(this.detailCode()),
      obligationId,
    });
  }

  /**
   * What a stored account holds of its opening obligations: a settlement or
   * an entry names only one it holds, and none is settled beyond its amount,
   * nor undone while settled.
   */
  private assertOpeningObligationsConsistent(): void {
    const record = `Customer account ${this.detailCode()}`;
    const ids = new Set(this.openingsSoFar.map((each) => each.id.asString()));
    const named = [...this.settlementsSoFar, ...this.entriesSoFar].flatMap(
      ({ obligation }) =>
        obligation?.source.document === 'opening' ? [obligation] : [],
    );
    for (const { source, obligationId } of named) {
      if (source.reference !== this.detailCode() || !ids.has(obligationId)) {
        throw new Error(
          `${record} names opening obligation ${obligationId}, which it does not hold`,
        );
      }
    }
    for (const opening of this.openingsSoFar) {
      const id = opening.id.asString();
      const settled = this.settledOnOpening(id);
      if (settled > opening.amount) {
        throw new Error(
          `${record} settles opening obligation ${id} beyond its amount`,
        );
      }
      if (!opening.active && settled > 0n) {
        throw new Error(
          `${record} has opening obligation ${id} undone while settled`,
        );
      }
    }
  }

  /** The receipt, when the sales data holds it now as this customer's. */
  private assertOwnReceipt(
    receiptReference: string,
    receipt: Receipt | null,
  ): Receipt {
    if (
      receipt === null ||
      receipt.reference !== receiptReference ||
      receipt.customer.detailCode !== this.detailCode()
    ) {
      throw new ReceiptNotFound(this.detailCode(), receiptReference);
    }
    return receipt;
  }

  private assertToSales(receiptReference: string): void {
    if (this.receiptStateOf(receiptReference) !== 'to-sales') {
      throw new ReceiptNotToSales(this.detailCode(), receiptReference);
    }
  }

  private assertNotBounced(receipt: Receipt): void {
    if (bounceOf(receipt) !== null) {
      throw new ChequeIsBounced(this.detailCode(), receipt.reference);
    }
  }

  /** The receipt's bounce in force. */
  private assertBounced(receipt: Receipt): ChequeBounce {
    const bounce = bounceOf(receipt);
    if (bounce === null) {
      throw new ChequeNotBounced(this.detailCode(), receipt.reference);
    }
    return bounce;
  }

  /** What is active from the bounced cheque: something, or there is nothing to decide. */
  private assertUsed(receiptReference: string): AccountSettlement[] {
    const used = this.activeFrom(receiptReference);
    if (used.length === 0) {
      throw new BouncedChequeUnused(this.detailCode(), receiptReference);
    }
    return used;
  }

  /** The active allocations and moves to credit of a receipt, in the order they were made. */
  private activeFrom(receiptReference: string): AccountSettlement[] {
    return this.settlementsSoFar.filter(
      (settlement) =>
        settlement.active && settlement.receiptReference === receiptReference,
    );
  }

  /**
   * A row's checks, in the contract's order (R): its document in the sales
   * data now, the obligation in that document's record, the document this
   * customer's now, the obligation active and firm, and no obligation of the
   * document settled from another account.
   */
  private assertSettleable(row: SettlementRow): SettleableObligation {
    const { target } = row;
    if (target.found !== 'obligation') throw missing(target);
    const { obligation } = target;
    const { reference } = obligation.source;
    if (obligation.customerDetailCode !== this.detailCode()) {
      throw new ObligationOfAnotherCustomer(reference, obligation.obligationId);
    }
    if (!obligation.active || obligation.kind !== 'firm') {
      throw new ObligationNotFirm(reference, obligation.obligationId);
    }
    this.assertSettledHereAlone(obligation);
    return obligation;
  }

  /** No obligation of the document settled from another account, by a read made under the lock. */
  private assertSettledHereAlone({
    source,
    settled,
  }: Pick<SettleableObligation, 'source' | 'settled'>): void {
    if (!settled.readUnderLock) {
      throw new Error(
        `The settlements of ${source.reference} were not read under the lock`,
      );
    }
    if (settled.fromAccountOtherThan(this.detailCode())) {
      throw settledElsewhere(source);
    }
  }

  /** The return part, when the sales data holds it now as this customer's, from the start date on. */
  private assertOwnReturn(
    partReference: string,
    { part, start }: ReturnDecisionFacts,
  ): ReturnPart {
    if (
      part === null ||
      part.reference !== partReference ||
      !start.includes(part.date) ||
      part.customer?.detailCode !== this.detailCode()
    ) {
      throw new ReturnNotFound(partReference);
    }
    return part;
  }

  private decisionInForceOn(partReference: string): ReturnDecision | null {
    return (
      this.decisionsSoFar.find(
        (each) => each.inForce && each.fields.partReference === partReference,
      ) ?? null
    );
  }

  /** The document the returned invoice owes through, ready to take the return: the contract's checks 6 to 8. */
  private assertReturnable(
    { proforma }: ReturnPart,
    invoiceReference: string,
    { document }: ReturnDecisionFacts,
  ): ReturnDocument {
    if (document === null) {
      throw proforma === null
        ? new ReturnInvoiceWithoutTerms(invoiceReference)
        : new ReturnInvoiceNotConverted(invoiceReference);
    }
    const expected: ObligationSource =
      proforma === null
        ? { document: 'invoice', reference: invoiceReference }
        : { document: 'proforma', reference: proforma.reference };
    if (!sameSource(document.source, expected)) {
      throw new Error(
        `The return of invoice ${invoiceReference} was given ${document.source.reference} to reduce, not ${expected.reference}`,
      );
    }
    if (document.customerDetailCode !== this.detailCode()) {
      throw new ObligationOfAnotherCustomer(document.source.reference, null);
    }
    this.assertSettledHereAlone(document);
    const ids = new Set(document.obligations.map((each) => each.obligationId));
    const onInvoice = document.settled
      .list()
      .filter(({ obligationId }) => ids.has(obligationId));
    if (
      bouncedChequeFlags(onInvoice, document.bounceOf).includes(
        'bounced-cheque',
      )
    ) {
      throw new ReturnChequeUndecided(invoiceReference);
    }
    return document;
  }

  /** Each row's obligation, among the invoice's own; the amounts above 0 and within what each still owes. */
  private assertReductions(
    document: ReturnDocument,
    rows: readonly ReturnReduction[],
  ): ReturnDocument['obligations'][number][] {
    const targets = rows.map(({ obligationId }) => {
      const target = document.obligations.find(
        (each) => each.obligationId === obligationId,
      );
      if (target === undefined) {
        throw missing({
          found: 'no-obligation',
          source: document.source,
          obligationId,
        });
      }
      return target;
    });
    this.assertAmountsAboveZero(rows.map((row) => row.amount));
    for (const target of targets) {
      const asked = sumOf(
        rows
          .filter((row) => row.obligationId === target.obligationId)
          .map((row) => row.amount),
      );
      if (asked > this.owedOn(target, document)) {
        throw new ObligationAmountExceeded(
          document.source.reference,
          target.obligationId,
        );
      }
    }
    return targets;
  }

  /** All the return can take off its invoice's obligations (design §5.3): min(R, W). */
  private requiredReduction(
    { amount }: ReturnPart,
    document: ReturnDocument,
  ): bigint {
    const owed = sumOf(
      document.obligations.map((each) => this.owedOn(each, document)),
    );
    return smallerOf(owed, amount);
  }

  private owedOn(
    { obligationId, amount }: ReturnDocument['obligations'][number],
    { source, settled }: ReturnDocument,
  ): bigint {
    this.assertSettledHoldsOwn({ source, obligationId, settled });
    return stillOwed(amount, settled.settledOn(obligationId));
  }

  /**
   * What a stored account holds of its triage: a decision always changes the
   * receipt's state, and whatever is active from a receipt is from one
   * allocated to sales.
   */
  private assertTriageConsistent(): void {
    const record = `Customer account ${this.detailCode()}`;
    const states = new Map<string, TriageDecisionKind>();
    for (const { receiptReference, kind } of this.triageSoFar) {
      if (states.get(receiptReference) === kind) {
        throw new Error(
          `${record} has receipt ${receiptReference} decided ${kind} twice in a row`,
        );
      }
      states.set(receiptReference, kind);
    }
    for (const { active, receiptReference } of this.settlementsSoFar) {
      if (!active || receiptReference === null) continue;
      const state = states.get(receiptReference) ?? 'pending';
      if (state !== 'to-sales') {
        throw new Error(
          `${record} uses receipt ${receiptReference}, which is ${state}`,
        );
      }
    }
  }

  /**
   * What a stored account holds of its return decisions: a return decided
   * once at a time, and each decision in force applying exactly what it
   * says, by settlements that name it.
   */
  private assertReturnDecisionsConsistent(): void {
    const record = `Customer account ${this.detailCode()}`;
    const inForce = this.decisionsSoFar.filter((each) => each.inForce);
    const parts = new Set(inForce.map((each) => each.fields.partReference));
    if (parts.size < inForce.length) {
      throw new Error(`${record} has a return decided twice at once`);
    }
    const applied = (kind: AccountSettlementKind, decisionId: string) =>
      sumOf(
        this.settlementsSoFar
          .filter(
            (each) =>
              each.active &&
              each.kind === kind &&
              each.returnDecisionId === decisionId,
          )
          .map((each) => each.amount),
      );
    for (const { id, fields } of inForce) {
      if (
        applied('return', id.asString()) !== fields.reduction ||
        applied('return-credit', id.asString()) !== fields.credit
      ) {
        throw new Error(
          `${record} has settlements other than its return decision ${id.asString()} applied`,
        );
      }
    }
    const ids = new Set(inForce.map((each) => each.id.asString()));
    const stray = this.settlementsSoFar.find(
      ({ active, returnDecisionId }) =>
        active && returnDecisionId !== null && !ids.has(returnDecisionId),
    );
    if (stray !== undefined) {
      throw new Error(
        `${record} has a settlement of return decision ${stray.returnDecisionId}, not in force`,
      );
    }
  }

  private assertAmountsAboveZero(amounts: readonly bigint[]): void {
    if (amounts.some((amount) => amount <= 0n)) {
      throw new SettlementAmountZero(this.detailCode());
    }
  }

  /**
   * The rows on each obligation, summed, within what it still owes — every
   * account's active settlements counted, as read under the customer lock
   * (`target.settled`), which must hold this account's own.
   */
  private assertWithinStillOwed(
    targets: readonly SettleableObligation[],
    rows: readonly SettlementRow[],
  ): void {
    const asked = new Map<string, bigint>();
    for (const [index, target] of targets.entries()) {
      const key = keyOf(target);
      asked.set(key, (asked.get(key) ?? 0n) + rows[index].amount);
    }
    for (const target of targets) {
      this.assertSettledHoldsOwn(target);
      const owed = stillOwed(
        target.amount,
        target.settled.settledOn(target.obligationId),
      );
      if (asked.get(keyOf(target))! > owed) {
        throw new ObligationAmountExceeded(
          target.source.reference,
          target.obligationId,
        );
      }
    }
  }

  /** The settlements read for `target` hold this account's own on it — else they were read from another state of it. */
  private assertSettledHoldsOwn(
    target: Pick<SettleableObligation, 'source' | 'obligationId' | 'settled'>,
  ): void {
    const missing = this.settlementsSoFar.find(
      (settlement) =>
        settlement.active &&
        settlement.obligation !== null &&
        sameSource(settlement.obligation.source, target.source) &&
        settlement.obligation.obligationId === target.obligationId &&
        !target.settled.includes(settlement.id.asString()),
    );
    if (missing !== undefined) {
      throw new Error(
        `The settlements read for ${target.source.reference} lack ${missing.id.asString()} of account ${this.detailCode()}`,
      );
    }
  }

  private settlementOf(
    kind: UndoableSettlementKind,
    settlementId: string,
  ): AccountSettlement | null {
    return (
      this.settlementsSoFar.find(
        (each) => each.kind === kind && each.id.asString() === settlementId,
      ) ?? null
    );
  }

  /** Makes a triage decision and its history entry, one version for both. */
  private decide(
    kind: TriageDecisionKind,
    receiptReference: string,
    reason: string | null,
    context: AccountWriteContext,
  ): void {
    const { by, at } = context;
    const version = this.nextVersion();
    this.triageSoFar.push(
      TriageDecision.made({ receiptReference, kind, by, at, reason, version }),
    );
    this.note(kind, version, reason, null, receiptReference, context);
  }

  private nextVersion(): number {
    this.currentVersion += 1;
    return this.currentVersion;
  }

  private settle(
    kind: AccountSettlementKind,
    receiptReference: string | null,
    obligation: SettledObligationRef | null,
    amount: bigint,
    action: AccountAction,
    version: number,
    context: AccountWriteContext,
  ): void {
    const settlement = AccountSettlement.made({
      kind,
      receiptReference,
      obligation,
      amount,
      by: context.by,
      at: context.at,
      version,
    });
    this.settlementsSoFar.push(settlement);
    this.entriesSoFar.push({
      action,
      by: context.by,
      at: context.at,
      version,
      reason: null,
      amount,
      receiptReference,
      obligation,
      settlementId: settlement.id.asString(),
    });
  }

  /** Marks a settlement undone, with its history entry. */
  private undo(
    settlement: AccountSettlement,
    version: number,
    reason: string,
    context: AccountWriteContext,
  ): void {
    const { by, at } = context;
    settlement.markUndone({ by, at, reason, version });
    this.entriesSoFar.push({
      action: UNDO_ACTIONS[settlement.kind],
      by,
      at,
      version,
      reason,
      amount: settlement.amount,
      receiptReference: settlement.receiptReference,
      obligation: settlement.obligation,
      settlementId: settlement.id.asString(),
    });
  }

  /** A history entry for a write that makes no settlement. */
  private note(
    action: AccountAction,
    version: number,
    reason: string | null,
    amount: bigint | null,
    receiptReference: string | null,
    context: AccountWriteContext,
  ): void {
    this.entriesSoFar.push({
      action,
      by: context.by,
      at: context.at,
      version,
      reason,
      amount,
      receiptReference,
      obligation: null,
      settlementId: null,
    });
  }

  /** The history entry of one opening obligation recorded or undone. */
  private noteOpening(
    action: 'record-opening-obligation' | 'undo-opening-obligation',
    opening: OpeningObligation,
    version: number,
    reason: string,
    context: AccountWriteContext,
  ): void {
    this.entriesSoFar.push({
      action,
      by: context.by,
      at: context.at,
      version,
      reason,
      amount: opening.amount,
      receiptReference: null,
      obligation: {
        source: openingSource(this.detailCode()),
        obligationId: opening.id.asString(),
      },
      settlementId: null,
    });
  }

  /** The one history entry of a return decision or its undo. */
  private noteReturn(
    action: 'decide-return' | 'undo-return',
    decision: ReturnDecision,
    version: number,
    reason: string | null,
    context: AccountWriteContext,
  ): void {
    this.entriesSoFar.push({
      action,
      by: context.by,
      at: context.at,
      version,
      reason,
      amount: decision.fields.amount,
      receiptReference: null,
      obligation: null,
      settlementId: null,
      returnDecisionId: decision.id.asString(),
    });
  }

  private undoneEvent(
    settlement: AccountSettlement,
    reason: string,
    context: AccountWriteContext,
    describer: AccountDescriber,
  ) {
    const amount = settlement.amount.toString();
    const { customerName } = context;
    if (settlement.kind === 'allocation') {
      return new AllocationUndone(
        this.detailCode(),
        customerName,
        reason,
        describer.receipt(settlement.receiptReference!),
        describer.obligation(settlement.obligation!),
        amount,
      );
    }
    if (settlement.kind === 'credit-move') {
      return new CreditMoveUndone(
        this.detailCode(),
        customerName,
        reason,
        describer.receipt(settlement.receiptReference!),
        amount,
      );
    }
    return new CreditSpendUndone(
      this.detailCode(),
      customerName,
      reason,
      describer.obligation(settlement.obligation!),
      amount,
    );
  }
}

const UNDO_ACTIONS: Readonly<Record<AccountSettlementKind, AccountAction>> = {
  allocation: 'undo-allocation',
  'credit-move': 'undo-credit-move',
  'credit-spend': 'undo-credit-spend',
  // A return's are undone with their decision, under its one entry.
  return: 'undo-return',
  'return-credit': 'undo-return',
  release: 'undo-release',
};

/** As an event carries it: decimal Rial text, `null` for nothing. */
function amountOrNull(amount: bigint): string | null {
  return amount === 0n ? null : amount.toString();
}

/** What goes back to forecast, checked last (the contract's check 11); `null` when nothing does. */
function assertForecast(
  part: ReturnPart,
  invoiceReference: string,
  request: ReturnDecisionRequest,
  found: ReturnDecisionFacts,
): ReturnForecast | null {
  if (request.forecast === null) return null;
  const { amount, date, expectedProformaVersion } = request.forecast;
  if (part.proforma === null || found.proforma?.approved !== true) {
    throw new ProformaNotApproved(part.proforma?.reference ?? invoiceReference);
  }
  if (found.proforma.version !== expectedProformaVersion) {
    throw new ProformaChanged(part.proforma.reference);
  }
  if (amount < 1n || amount > part.amount) {
    throw new ReturnForecastAmountInvalid(part.reference);
  }
  if (date.isBefore(part.date)) {
    throw new ReturnForecastBeforeReturn(part.reference);
  }
  return { amount, date };
}

function returnSnapshot(
  { fields }: ReturnDecision,
  part: ReturnPart | null,
): ReturnSnapshot {
  return {
    reference: fields.partReference,
    number: part?.number ?? null,
    invoiceReference: fields.invoiceReference,
    invoiceNumber: part?.invoice?.number ?? null,
  };
}

/** The refusal of a document's obligation that another account settled. */
function settledElsewhere({ document, reference }: ObligationSource): Error {
  switch (document) {
    case 'proforma': {
      return new ProformaSettledFromAnotherAccount(reference);
    }
    case 'invoice': {
      return new InvoiceSettledFromAnotherAccount(reference);
    }
    case 'opening': {
      // Only its own account can settle one, so no stored data reads so.
      return new Error(
        `The opening obligations of ${reference} are settled from another account`,
      );
    }
  }
}

/** The refusal of a row whose document or obligation was not found. */
function missing(
  target: Exclude<SettlementTarget, { found: 'obligation' }>,
): Error {
  const {
    found,
    source: { document, reference },
    obligationId,
  } = target;
  switch (document) {
    case 'proforma': {
      return found === 'no-document'
        ? new SettlementProformaNotFound(reference)
        : new ObligationNotFound(reference, obligationId);
    }
    case 'invoice': {
      return found === 'no-document'
        ? new SalesInvoiceNotFound(reference)
        : new InvoiceObligationNotFound(reference, obligationId);
    }
    case 'opening': {
      return new OpeningObligationNotFound(reference, obligationId);
    }
  }
}

function refOf(obligation: SettleableObligation): SettledObligationRef {
  return {
    source: obligation.source,
    obligationId: obligation.obligationId,
  };
}

function keyOf(obligation: SettleableObligation): string {
  return [
    obligation.source.document,
    obligation.source.reference,
    obligation.obligationId,
  ].join('\u0000');
}

function sumOf(amounts: readonly bigint[]): bigint {
  return amounts.reduce((total, amount) => total + amount, 0n);
}

function snapshotOf(receipt: Receipt): ReceiptSnapshot {
  return {
    reference: receipt.reference,
    label: receiptLabel(receipt, receipt.reference),
    description: receipt.description,
  };
}

function openingSnapshot({
  id,
  amount,
  dueDate,
}: OpeningObligation): OpeningObligationSnapshot {
  return {
    id: id.asString(),
    amount: amount.toString(),
    dueDate: dueDate.asString(),
  };
}

function amountSnapshot(
  obligation: SettleableObligation,
  amount: bigint,
): SettledAmountSnapshot {
  return {
    source: obligation.source,
    documentNumber: obligation.documentNumber,
    title: obligation.title,
    amount: amount.toString(),
  };
}

/** The smaller of two amounts (`Math.min` takes no `bigint`). */
function smallerOf(left: bigint, right: bigint): bigint {
  if (left < right) return left;
  return right;
}
