/**
 * The daily BOM's sample (issue #143): the inspector weighs a sample of `length` whole centimetres,
 * and the weight of one metre is `sample × 100 ÷ length`, rounded half-up to 2 decimals. The API
 * computes and stores it; the form repeats the same arithmetic only to show it before saving, and
 * to rescale an edit's per-metre weights when the length is corrected.
 *
 * The arithmetic is decimal, never binary: `0.1 × 100 ÷ 80` is `0.12499999…` in floating point and
 * would round down, where the stakeholder's 0.125 rounds up to 0.13. Each number is read from its
 * shortest decimal spelling into an exact fraction of big integers, and only the rounded result
 * becomes a `number` again.
 */

/** Whole centimetres above zero, with no upper bound. */
export function isSampleLength(length: number): boolean {
  return Number.isInteger(length) && length > 0;
}

/** The weight of one metre of a sample weighing `sampleWeight` grams over `sampleLength`
 * centimetres, or `null` while either cannot be used (an empty or non-positive weight, a length
 * that is no whole number above zero). */
export function perMetreWeight(sampleWeight: number, sampleLength: number): number | null {
  if (!isPositive(sampleWeight) || !isSampleLength(sampleLength)) {
    return null;
  }
  const weight = toFraction(sampleWeight);
  return toHundredths(weight.numerator * 100n, weight.denominator * BigInt(sampleLength));
}

/** A per-metre weight measured on a sample of `oldLength` centimetres, carried onto a corrected
 * `newLength`: `weight × oldLength ÷ newLength`, rounded like `perMetreWeight`. `null` for an
 * unmeasured weight or an unusable length. */
export function rescaledWeight(
  weight: number,
  oldLength: number,
  newLength: number,
): number | null {
  if (!isPositive(weight) || !isSampleLength(oldLength) || !isSampleLength(newLength)) {
    return null;
  }
  const fraction = toFraction(weight);
  return toHundredths(
    fraction.numerator * BigInt(oldLength),
    fraction.denominator * BigInt(newLength),
  );
}

function isPositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

interface Fraction {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

/** `value` (finite, positive) as the exact fraction its shortest decimal spelling names —
 * `0.1` is 1/10, `1e-7` is 1/10000000 — not the binary double behind it. */
function toFraction(value: number): Fraction {
  const [mantissa, exponentText = '0'] = String(value).split('e');
  const [whole, fractional = ''] = mantissa.split('.');
  const scale = fractional.length - Number(exponentText);
  const digits = BigInt(whole + fractional);
  return scale >= 0
    ? { numerator: digits, denominator: 10n ** BigInt(scale) }
    : { numerator: digits * 10n ** BigInt(-scale), denominator: 1n };
}

/** `numerator ÷ denominator` (both positive) rounded half-up to hundredths. */
function toHundredths(numerator: bigint, denominator: bigint): number {
  const hundredths = (numerator * 200n + denominator) / (denominator * 2n);
  return Number(hundredths) / 100;
}
