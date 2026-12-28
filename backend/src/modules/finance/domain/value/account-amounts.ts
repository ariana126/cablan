/**
 * The document an obligation belongs to: a pro-forma, or (area 3b) a sales
 * invoice with terms of its own — by the sales data's reference; or no
 * document at all, `opening`: what a customer owed from before finance's
 * start, referenced by the account's detail code.
 */
export interface ObligationSource {
  readonly document: 'proforma' | 'invoice' | 'opening';
  readonly reference: string;
}

export function sameSource(
  left: ObligationSource,
  right: ObligationSource,
): boolean {
  return left.document === right.document && left.reference === right.reference;
}

/** The references of the sources that are `document`s, each once. */
export function referencesOf(
  document: ObligationSource['document'],
  sources: readonly ObligationSource[],
): string[] {
  return [
    ...new Set(
      sources
        .filter((source) => source.document === document)
        .map((source) => source.reference),
    ),
  ];
}

/** Which obligation a settlement concerns, by its document and its id. */
export interface SettledObligationRef {
  readonly source: ObligationSource;
  readonly obligationId: string;
}

/** What the amounts of design §5.2 read of a settlement of a customer's account. */
export interface CountedSettlement {
  readonly kind:
    | 'allocation'
    | 'credit-move'
    | 'credit-spend'
    | 'return'
    | 'return-credit'
    | 'release';
  /** The receipt it takes money from: an allocation's and a move to credit's. */
  readonly receiptReference: string | null;
  /** The obligation it settles: an allocation's, a credit spend's, a return's (area 7) and a release's (area 7b). */
  readonly obligation: SettledObligationRef | null;
  /** In Rial, above 0. */
  readonly amount: bigint;
  /** Not undone. */
  readonly active: boolean;
}

/** What a receipt has given (design §5.2), in Rial. */
export interface ReceiptAmounts {
  readonly allocated: bigint;
  readonly toCredit: bigint;
  /** Never negative; 0 for a bounced cheque, or a receipt not in the sales data. */
  readonly unallocated: bigint;
}

/**
 * A receipt's amounts (design §5.2, the contract's "Amounts"): its active
 * allocations, its active moves to credit, and what is left of `amount` —
 * never below 0, even when the sales data lowered it below what is used
 * (the `receipt-mismatch` flag says so); 0 when it is `bounced`, a cheque
 * whose bounce is in force (area 5), or when the sales data no longer holds
 * it (`amount` `null`).
 */
export function receiptAmounts(
  receiptReference: string,
  amount: bigint | null,
  settlements: readonly CountedSettlement[],
  bounced: boolean,
): ReceiptAmounts {
  const own = settlements.filter(
    (settlement) =>
      settlement.active && settlement.receiptReference === receiptReference,
  );
  const allocated = sum(own.filter((each) => each.kind === 'allocation'));
  const toCredit = sum(own.filter((each) => each.kind === 'credit-move'));
  if (bounced || amount === null) {
    return { allocated, toCredit, unallocated: 0n };
  }
  const left = amount - allocated - toCredit;
  return { allocated, toCredit, unallocated: left > 0n ? left : 0n };
}

/** What is settled of an obligation (design §5.2): its active allocations and credit spends, what returns took off it (area 7), and what closing its pro-forma released (area 7b). */
export function obligationSettled(
  obligation: SettledObligationRef,
  settlements: readonly CountedSettlement[],
): bigint {
  return sum(
    settlements.filter(
      (settlement) =>
        settlement.active &&
        settlement.kind !== 'credit-move' &&
        settlement.kind !== 'return-credit' &&
        settlement.obligation !== null &&
        sameSource(settlement.obligation.source, obligation.source) &&
        settlement.obligation.obligationId === obligation.obligationId,
    ),
  );
}

/** An obligation's amount less what is settled of it. */
export function stillOwed(amount: bigint, settled: bigint): bigint {
  return amount - settled;
}

/** A customer's credit balance (design §5.2): the opening credit, plus the active moves in and the active credit from returns (area 7), less the active spends. */
export function creditBalance(
  openingCredit: bigint,
  settlements: readonly CountedSettlement[],
): bigint {
  const active = settlements.filter((settlement) => settlement.active);
  return (
    openingCredit +
    sum(active.filter((each) => each.kind === 'credit-move')) +
    sum(active.filter((each) => each.kind === 'return-credit')) -
    sum(active.filter((each) => each.kind === 'credit-spend'))
  );
}

function sum(settlements: readonly CountedSettlement[]): bigint {
  return settlements.reduce((total, each) => total + each.amount, 0n);
}
