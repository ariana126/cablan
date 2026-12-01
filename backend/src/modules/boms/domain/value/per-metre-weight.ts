import Decimal from 'decimal.js';

// The arithmetic behind a daily BOM's per-metre weights (issue #143), which
// `SampleLength` builds on. Both round half-up to 2 decimals, as the
// stakeholder agreed (0.125 → 0.13, 23.333… → 23.33, 6.666… → 6.67).
//
// The arithmetic is decimal, not binary floating point: in doubles
// 1.005 × 100 is 100.49999999999999, which a float rounding takes down to
// 1.00. A `Decimal` is built from a weight's shortest decimal form (`1.005`,
// never its binary expansion); the working precision is raised well above
// the 20 significant digits `decimal.js` defaults to, so a quotient's own
// rounding can never decide the second decimal.
const Exact = Decimal.clone({ precision: 64 });
const CENTIMETRES_PER_METRE = 100;

/** The weight of one metre, from `sampleGrams` weighed on `centimetres`. */
export function perMetreWeight(
  sampleGrams: number,
  centimetres: number,
): number {
  return roundedToHundredths(
    new Exact(sampleGrams).times(CENTIMETRES_PER_METRE).dividedBy(centimetres),
  );
}

/**
 * A per-metre `weight` computed on a sample of `previousCentimetres`, once
 * the sample's length is corrected to `correctedCentimetres`: in proportion.
 */
export function rescaledWeight(
  weight: number,
  previousCentimetres: number,
  correctedCentimetres: number,
): number {
  return roundedToHundredths(
    new Exact(weight)
      .times(previousCentimetres)
      .dividedBy(correctedCentimetres),
  );
}

function roundedToHundredths(value: Decimal): number {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}
