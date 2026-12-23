import { LinkedInvoice } from './linked-invoice';
import { ActiveSettlement, SettledObligations } from './settled-obligations';

/** A prepayment as an ending finds it: its amount, and what is settled of it. In Rial. */
export interface PrepaymentStanding {
  readonly obligationId: string;
  readonly amount: bigint;
  readonly settled: bigint;
}

/** What ending a pro-forma does to one of its obligations, in Rial. */
export interface PrepaymentRelease {
  readonly obligationId: string;
  /** No longer owed. The obligation keeps its amount and stays active. */
  readonly released: bigint;
  /** What had paid it and goes to the customer's credit. */
  readonly freed: bigint;
}

/** A settlement an ending frees, whole or in part: 0 < `freed` ≤ its amount. */
export interface FreedSettlement {
  readonly settlement: ActiveSettlement;
  readonly freed: bigint;
}

/** Why a pro-forma can't be voided or closed (design §5.1, §5.2), in the order they are checked. */
export const ENDING_BLOCKERS = [
  'converted-invoices',
  'unconverted-invoice',
  'other-account',
  'bounced-cheque',
  'no-detail-code',
] as const;
export type EndingBlocker = (typeof ENDING_BLOCKERS)[number];

/** What voiding or closing a pro-forma now would do. While blocked it does nothing: no row, both totals 0. */
export interface ProformaEnding {
  readonly blockedBy: EndingBlocker | null;
  readonly rows: readonly PrepaymentRelease[];
  /** Newest first. */
  readonly freed: readonly FreedSettlement[];
  /** The rows' total, in Rial. */
  readonly released: bigint;
  /** The freed total, in Rial: what the customer's credit goes up by. */
  readonly toCredit: bigint;
}

/** What an ending is worked out from, beside the pro-forma's record. */
export interface EndingFacts {
  /** The invoices the sales data links to the pro-forma now. */
  readonly linked: readonly LinkedInvoice[];
  /** What the customer accounts settled of its obligations now. */
  readonly settled: SettledObligations;
  /** The pro-forma's customer's now; `null` when it matches none. */
  readonly detailCode: string | null;
  /** The receipts, of those paying it, that are cheques with a bounce in force. */
  readonly bouncedReceipts: ReadonlySet<string>;
}

/** An ending that frees and releases nothing: only the status moves. */
export const NOTHING_FREED: ProformaEnding = {
  blockedBy: null,
  rows: [],
  freed: [],
  released: 0n,
  toCredit: 0n,
};

/** An ending of these rows, freeing what paid them. */
export function endingOf(
  rows: readonly PrepaymentRelease[],
  settled: SettledObligations,
): ProformaEnding {
  return {
    blockedBy: null,
    rows,
    freed: settlementsToFree(rows, settled),
    released: sum(rows.map((row) => row.released)),
    toCredit: sum(rows.map((row) => row.freed)),
  };
}

/** An ending that can't happen now. */
export function blockedEnding(blockedBy: EndingBlocker): ProformaEnding {
  return { blockedBy, rows: [], freed: [], released: 0n, toCredit: 0n };
}

/**
 * What closing releases of the prepayments (design §5.2): their total less
 * what converted invoices `used` of it. Every unpaid part goes first, then
 * what is paid (`freed`), each from the last prepayment backwards. In term
 * order, those nothing is released of left out.
 */
export function releaseUnused(
  prepayments: readonly PrepaymentStanding[],
  used: bigint,
): PrepaymentRelease[] {
  const unused = sum(prepayments.map((each) => each.amount)) - used;
  const unpaid = takenFromLast(
    prepayments.map(({ amount, settled }) => amount - settled),
    unused,
  );
  const paid = takenFromLast(
    prepayments.map(({ settled }) => settled),
    unused - sum(unpaid),
  );
  return prepayments
    .map(({ obligationId }, index) => ({
      obligationId,
      released: unpaid[index] + paid[index],
      freed: paid[index],
    }))
    .filter(({ released }) => released > 0n);
}

/**
 * The payments that make up what `rows` free (design §5.2): each
 * obligation's newest first, the last one only as far as needed. Only
 * money is freed — an allocation or a credit spend, never what a return
 * took off or an earlier close released. Newest first over all of them.
 */
export function settlementsToFree(
  rows: readonly Pick<PrepaymentRelease, 'obligationId' | 'freed'>[],
  settled: SettledObligations,
): FreedSettlement[] {
  const left = new Map(rows.map((row) => [row.obligationId, row.freed]));
  const freed: FreedSettlement[] = [];
  for (const settlement of newestFirst(settled.list())) {
    const wanted = left.get(settlement.obligationId) ?? 0n;
    if (wanted <= 0n || !isMoney(settlement)) continue;
    const taken = smallerOf(settlement.amount, wanted);
    left.set(settlement.obligationId, wanted - taken);
    freed.push({ settlement, freed: taken });
  }
  for (const [obligationId, amount] of left) {
    if (amount > 0n) {
      throw new Error(
        `Obligation ${obligationId} has no payment left to free ${amount} Rials from`,
      );
    }
  }
  return freed;
}

function isMoney({ kind }: ActiveSettlement): boolean {
  return kind === 'allocation' || kind === 'credit-spend';
}

/** Those of one instant by their order: the later is the newer. */
function newestFirst(
  settlements: readonly ActiveSettlement[],
): ActiveSettlement[] {
  return settlements
    .toReversed()
    .toSorted((left, right) => right.at.getTime() - left.at.getTime());
}

/** `wanted` (nothing when not above 0) taken from `amounts`, the last one first; what each gives. */
function takenFromLast(amounts: readonly bigint[], wanted: bigint): bigint[] {
  let left = wanted > 0n ? wanted : 0n;
  return amounts
    .toReversed()
    .map((amount) => {
      const taken = smallerOf(amount, left);
      left -= taken;
      return taken;
    })
    .toReversed();
}

function sum(amounts: readonly bigint[]): bigint {
  return amounts.reduce((total, amount) => total + amount, 0n);
}

/** The smaller of two amounts (`Math.min` takes no `bigint`). */
function smallerOf(left: bigint, right: bigint): bigint {
  if (left < right) return left;
  return right;
}
