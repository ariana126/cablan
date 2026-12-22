/**
 * How many Rials one unit of a stored Nosa amount is: Nosa's database keeps
 * money in hundreds of Rials, and its own screens show it × 100. Every amount
 * column the adapter reads shares the scale (pro-forma lines `prtr_*`, invoice
 * lines `str_*`, the ledger `tr_Cre`/`tr_Deb`, cheques `cfcd_Amount`).
 * Quantities and percentages do not.
 *
 * Established 2026-12-22 from the data and the screen, not from a setting:
 * pro-forma 1405090801 is stored as 165920000.0000 and shown as
 * 16,592,000,000, and ledger lines whose description states a quantity and a
 * rate hold a hundredth of their product. Where Nosa's client applies it was
 * not found.
 */
const RIALS_PER_STORED_UNIT = 100;

/**
 * The SQL reading `amount`, an expression over stored Nosa amounts, as whole
 * Rials in text — never through a float.
 *
 * - scaled **before** the cast to a whole number: stored amounts carry up to
 *   two decimals, which are real Rials;
 * - widened to a decimal before it is scaled: `money` × 100 stays `money`,
 *   which overflows past about 9.2e14.
 */
export function inRials(amount: string): string {
  return `CONVERT(varchar(40), CAST(
    CAST(${amount} AS decimal(24, 4)) * ${RIALS_PER_STORED_UNIT}
  AS decimal(38, 0)))`;
}
