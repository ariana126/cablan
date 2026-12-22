/**
 * An amount of `owner` as a JSON number — exactly, or not at all (a 500,
 * logged by the controller): a bigint beyond `Number.MAX_SAFE_INTEGER` would
 * be rounded silently.
 */
export function exactRials(amount: bigint, owner: string): number {
  if (
    amount > BigInt(Number.MAX_SAFE_INTEGER) ||
    amount < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    throw new Error(
      `An amount ${amount} of ${owner} is beyond what a JSON number carries exactly`,
    );
  }
  return Number(amount);
}
