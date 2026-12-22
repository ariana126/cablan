import { TermAmount } from './settlement-term';

/**
 * What each of `amounts` comes to of `total`, in Rial, in their order (area
 * 2's design §5.1; shared by a pro-forma's terms and an invoice's): a
 * percentage is ⌊total × p / 100⌋ — except that, with no remainder and the
 * percentages reaching 100, the last percentage takes the rounding
 * difference so the total is exact; the remainder is `total` less every
 * other, and may come out ≤ 0.
 */
export function termAmountsAgainst(
  total: bigint,
  amounts: readonly TermAmount[],
): bigint[] {
  const resolved = amounts.map((amount) => {
    if (amount.kind === 'fixed') return amount.rials;
    if (amount.kind === 'percentage') {
      return (total * BigInt(amount.percent)) / 100n;
    }
    return 0n;
  });
  const remainder = amounts.findIndex((amount) => amount.kind === 'remainder');
  if (remainder !== -1) {
    resolved[remainder] = total - sumExcept(resolved, remainder);
  } else if (percentSum(amounts) === 100) {
    const last = amounts.findLastIndex(
      (amount) => amount.kind === 'percentage',
    );
    const percentages = resolved.map((amount, index) =>
      amounts[index].kind === 'percentage' ? amount : 0n,
    );
    resolved[last] = total - sumExcept(percentages, last);
  }
  return resolved;
}

/** What `resolved` — `amounts` against some total — comes to without its remainder. */
export function sumWithoutRemainder(
  resolved: readonly bigint[],
  amounts: readonly TermAmount[],
): bigint {
  return resolved
    .filter((_, index) => amounts[index].kind !== 'remainder')
    .reduce((total, amount) => total + amount, 0n);
}

/** The percentages' whole numbers added up; 0 without any. */
export function percentSum(amounts: readonly TermAmount[]): number {
  return amounts
    .flatMap((amount) => (amount.kind === 'percentage' ? [amount.percent] : []))
    .reduce((total, percent) => total + percent, 0);
}

/** Fixed Rials or the percentage as decimal text, as entered; `null` for the remainder. */
export function amountAsEntered(amount: TermAmount): string | null {
  if (amount.kind === 'fixed') return amount.rials.toString();
  if (amount.kind === 'percentage') return String(amount.percent);
  return null;
}

function sumExcept(amounts: readonly bigint[], left: number): bigint {
  return amounts
    .filter((_, index) => index !== left)
    .reduce((total, amount) => total + amount, 0n);
}
