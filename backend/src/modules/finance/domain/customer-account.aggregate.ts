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
import { ReceiptAllocated } from './events/receipt-allocated.event';
import { ReceiptBroughtBack } from './events/receipt-brought-back.event';
import { ReceiptSetAside } from './events/receipt-set-aside.event';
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
import { ProformaSettledFromAnotherAccount } from './exceptions/proforma-settled-from-another-account.exception';
import { ReceiptAlreadySetAside } from './exceptions/receipt-already-set-aside.exception';
import { ReceiptAmountExceeded } from './exceptions/receipt-amount-exceeded.exception';
import { ReceiptHasSettlements } from './exceptions/receipt-has-settlements.exception';
import { ReceiptIsSetAside } from './exceptions/receipt-is-set-aside.exception';
import { ReceiptNotFound } from './exceptions/receipt-not-found.exception';
import { ReceiptNotSetAside } from './exceptions/receipt-not-set-aside.exception';
import { SalesInvoiceNotFound } from './exceptions/sales-invoice-not-found.exception';
import { SettlementAlreadyUndone } from './exceptions/settlement-already-undone.exception';
import { SettlementAmountZero } from './exceptions/settlement-amount-zero.exception';
import { SettlementNotFound } from './exceptions/settlement-not-found.exception';
import { SettlementProformaNotFound } from './exceptions/settlement-proforma-not-found.exception';
import {
  creditBalance,
  obligationSettled,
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
} from './value/account-settlement';
import { ChequeBounce } from './value/cheque-standing';
import { StoredChequeWait } from './value/cheque-wait';
import { requiredReason } from './value/reason';
import { bounceOf, Receipt, receiptLabel } from './value/receipt';
import { SetAside, SetAsideView, StoredSetAside } from './value/set-aside';
import {
  SettleableObligation,
  SettlementRow,
  SettlementTarget,
} from './value/settlement-target';

/** Who writes on an account, when, and the customer's name the sales data gives now (the audit entry's subject). */
export interface AccountWriteContext {
  readonly by: AccountActor;
  /** The framework clock's now. */
  readonly at: Date;
  readonly customerName: string | null;
}

/**
 * How an undo or a bring-back names what it concerns in its event, as the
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
  /** In the order they were made, in force and brought back alike. */
  readonly setAsides: readonly StoredSetAside[];
  /** (Area 5) in the order they were made. */
  readonly chequeWaits: readonly StoredChequeWait[];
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
 * the customer's detail code: the receipts set aside, the allocations of
 * receipts to obligations, the moves of receipts' surplus to credit, the
 * credit spent on obligations and the opening credit — every settlement
 * undoable with a reason, never deleted (R7) — and its history. A customer
 * nobody has acted on has no record (`opened`); its first write creates one.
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
 */
export class CustomerAccount extends AggregateRoot {
  private opening: bigint;
  private readonly settlementsSoFar: AccountSettlement[];
  private readonly loadedSettlements: number;
  private readonly setAsidesSoFar: SetAside[];
  private readonly loadedSetAsides: number;
  private readonly waitsSoFar: StoredChequeWait[];
  private readonly loadedWaits: number;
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
    this.setAsidesSoFar = state.setAsides.map((stored) =>
      SetAside.fromPersistence(stored),
    );
    this.loadedSetAsides = state.setAsides.length;
    this.waitsSoFar = [...state.chequeWaits];
    this.loadedWaits = state.chequeWaits.length;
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
      setAsides: [],
      chequeWaits: [],
      entries: [],
    });
  }

  /**
   * A stored account, refused loudly (a plain `Error`, so a 500) when it
   * breaks what every write leaves: an opening credit or a credit balance
   * below 0, a receipt set aside twice at once, or history entries of a
   * version other than writes it has had. `entries` may be left out (`[]`)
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
    const inForce = state.setAsides
      .filter((setAside) => setAside.broughtBack === null)
      .map((setAside) => setAside.receiptReference);
    if (new Set(inForce).size < inForce.length) {
      throw new Error(`${record} has a receipt set aside twice at once`);
    }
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

  /** Design §5.2: the opening credit, plus the active moves in, less the active spends. */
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

  /** In the order they were made, in force and brought back alike — frozen copies. */
  setAsides(): readonly SetAsideView[] {
    return this.setAsidesSoFar.map((setAside) => setAside.view());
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

  /** The set-aside of `receiptReference` in force (a frozen copy), `null` when it is not set aside. */
  setAsideOf(receiptReference: string): SetAsideView | null {
    return this.setAsideInForce(receiptReference)?.view() ?? null;
  }

  isSetAside(receiptReference: string): boolean {
    return this.setAsideInForce(receiptReference) !== null;
  }

  /**
   * What an undo of the settlement of `kind` with this id concerns — its
   * receipt and its obligation, for its event to name — or `null` when the
   * account has no such settlement (the undo then refuses it).
   */
  concernedBy(
    kind: AccountSettlementKind,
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
      bounced || this.isSetAside(receiptReference),
    );
  }

  /** What this account settled of an obligation: its active allocations and credit spends. */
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

  /** The set-asides made since the account was loaded — what a save inserts. */
  setAsidesSinceLoad(): readonly SetAsideView[] {
    return this.setAsidesSoFar
      .slice(this.loadedSetAsides)
      .map((setAside) => setAside.view());
  }

  /** The loaded set-asides a write since then brought back — what a save updates. */
  setAsidesBroughtBackSinceLoad(): readonly SetAsideView[] {
    return this.setAsidesSoFar
      .slice(0, this.loadedSetAsides)
      .filter(
        (setAside) =>
          setAside.broughtBack !== null &&
          setAside.broughtBack.version > this.versionAtLoad,
      )
      .map((setAside) => setAside.view());
  }

  /** The cheque waits made since the account was loaded — what a save inserts. */
  chequeWaitsSinceLoad(): readonly StoredChequeWait[] {
    return this.waitsSoFar.slice(this.loadedWaits);
  }

  /** The history entries written since the account was loaded, oldest first — what a save appends. */
  entriesSinceLoad(): readonly AccountEntry[] {
    return this.entriesSoFar.slice(this.loadedEntries);
  }

  /**
   * Allocates `receipt` (the customer's receipt `receiptReference` as the
   * sales data holds it now, `null` when it holds no such receipt of this
   * customer) to the rows' obligations (design R3), checked in the
   * contract's order: the version, the receipt, not set aside, not bounced, each row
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
    this.assertNotSetAside(receiptReference);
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
   * the version, the receipt, not set aside, not bounced, the amount above 0 and within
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
    this.assertNotSetAside(receiptReference);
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
   */
  undoSettlement(
    expectedVersion: number,
    kind: AccountSettlementKind,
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
   * Sets `receipt` aside, with a reason (design R6): the version, the
   * receipt, nothing allocated or moved to credit from it, not set aside
   * already, then the reason.
   */
  setAside(
    expectedVersion: number,
    receiptReference: string,
    receipt: Receipt | null,
    reason: string | null,
    context: AccountWriteContext,
  ): void {
    this.assertVersion(expectedVersion);
    const found = this.assertOwnReceipt(receiptReference, receipt);
    if (this.activeFrom(receiptReference).length > 0) {
      throw new ReceiptHasSettlements(this.detailCode(), receiptReference);
    }
    if (this.isSetAside(receiptReference)) {
      throw new ReceiptAlreadySetAside(this.detailCode(), receiptReference);
    }
    const given = requiredReason(reason, this.detailCode());
    const version = this.nextVersion();
    this.setAsidesSoFar.push(
      SetAside.made(receiptReference, {
        by: context.by,
        at: context.at,
        reason: given,
        version,
      }),
    );
    this.note('set-aside', version, given, null, receiptReference, context);
    this.recordThat(
      new ReceiptSetAside(
        this.detailCode(),
        context.customerName,
        given,
        snapshotOf(found),
      ),
    );
  }

  /**
   * Brings a receipt set aside back into the sales process, with a reason
   * (design R6): the version, set aside now, then the reason. The sales
   * data need not hold it any more.
   */
  bringBack(
    expectedVersion: number,
    receiptReference: string,
    reason: string | null,
    context: AccountWriteContext,
    describer: AccountDescriber,
  ): void {
    this.assertVersion(expectedVersion);
    const setAside = this.setAsideInForce(receiptReference);
    if (setAside === null) {
      throw new ReceiptNotSetAside(this.detailCode(), receiptReference);
    }
    const given = requiredReason(reason, this.detailCode());
    const version = this.nextVersion();
    setAside.bringBack({
      by: context.by,
      at: context.at,
      reason: given,
      version,
    });
    this.note('bring-back', version, given, null, receiptReference, context);
    this.recordThat(
      new ReceiptBroughtBack(
        this.detailCode(),
        context.customerName,
        given,
        describer.receipt(receiptReference),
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

  private assertVersion(expectedVersion: number): void {
    if (expectedVersion !== this.currentVersion) {
      throw new CustomerAccountChanged(this.detailCode());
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

  private assertNotSetAside(receiptReference: string): void {
    if (this.isSetAside(receiptReference)) {
      throw new ReceiptIsSetAside(this.detailCode(), receiptReference);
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
    if (!obligation.settled.readUnderLock) {
      throw new Error(
        `The settlements of ${reference} were not read under the lock`,
      );
    }
    if (obligation.settled.fromAccountOtherThan(this.detailCode())) {
      throw obligation.source.document === 'invoice'
        ? new InvoiceSettledFromAnotherAccount(reference)
        : new ProformaSettledFromAnotherAccount(reference);
    }
    return obligation;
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
  private assertSettledHoldsOwn(target: SettleableObligation): void {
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
    kind: AccountSettlementKind,
    settlementId: string,
  ): AccountSettlement | null {
    return (
      this.settlementsSoFar.find(
        (each) => each.kind === kind && each.id.asString() === settlementId,
      ) ?? null
    );
  }

  private setAsideInForce(receiptReference: string): SetAside | null {
    return (
      this.setAsidesSoFar.find(
        (setAside) =>
          setAside.inForce() && setAside.receiptReference === receiptReference,
      ) ?? null
    );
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
    reason: string,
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
};

/** The refusal of a row whose document or obligation was not found. */
function missing(
  target: Exclude<SettlementTarget, { found: 'obligation' }>,
): Error {
  const { document, reference } = target.source;
  if (target.found === 'no-document') {
    return document === 'invoice'
      ? new SalesInvoiceNotFound(reference)
      : new SettlementProformaNotFound(reference);
  }
  return document === 'invoice'
    ? new InvoiceObligationNotFound(reference, target.obligationId)
    : new ObligationNotFound(reference, target.obligationId);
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
