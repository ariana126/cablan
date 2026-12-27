import { inRials } from './rial-amount.sql';

/** The amount of the pro-forma line `t`, in stored units. */
export const PROFORMA_LINE_AMOUNT = `ISNULL(t.prtr_Price, 0)
      - ISNULL(t.prtr_DirectDiscount, 0)
      + ISNULL(t.prtr_DirectTax, 0)
      + ISNULL(t.prtr_DirectFare, 0)`;

/** The final amount of the pro-forma `p`: its lines' sum. */
const FINAL_AMOUNT = inRials(`ISNULL((
    SELECT SUM(
      ${PROFORMA_LINE_AMOUNT})
    FROM dbo._ProformaTranses AS t
    WHERE t.prtr_ProformaKey = p.pr_Key
  ), 0)`);

/** The columns of one pro-forma row, as the list reads it. */
const PROFORMA_ROWS = `
SELECT
  CONVERT(varchar(40), p.pr_Key)            AS reference,
  CONVERT(nvarchar(40), p.pr_Num)           AS number,
  CONVERT(char(10), p.pr_Date, 23)          AS date,
  CONVERT(char(10), p.pr_ValidityDate, 23)  AS validUntil,
  CASE WHEN d.det_Key IS NULL THEN 0 ELSE 1 END AS customerKnown,
  d.det_Code                                AS detailCode,
  d.det_Name                                AS customerName,
  ${FINAL_AMOUNT} AS finalAmount`;

/** The tables `PROFORMA_ROWS`' columns come from. */
const PROFORMA_TABLES = `
FROM dbo._Proformas AS p
LEFT JOIN dbo._InvCenters AS ic ON ic.ic_Key = p.pr_CustKey
LEFT JOIN dbo._Dets AS d ON d.det_Key = ic.ic_DetKey
`;

/**
 * Every series-20 pro-forma dated on or after `@start`, one row each, in one
 * query (ADR 0012: never a query per row). Kept as plain SQL (the shared
 * `PROFORMA_ROWS` plus its `WHERE`) so it can be run by hand against Nosa when the mapping is checked on staging —
 * the adapter has no automated test (no test reaches Nosa).
 *
 * - header `dbo._Proformas`; customer by LEFT JOIN through its centre,
 *   `dbo._InvCenters` (`ic_Key = pr_CustKey`), to that centre's detail account
 *   in `dbo._Dets` (`det_Key = ic_DetKey`), so a pro-forma whose centre has no
 *   detail account is kept (`customerKnown` 0). Never `_Dets` on `pr_CustKey`
 *   directly: it is a centre's key, and the two tables' integer keys overlap,
 *   so that join silently names an unrelated customer;
 * - final amount: the sum of its lines' price − direct discount + direct tax
 *   + direct fare (each NULL read as 0), in whole Rials as text (`inRials`:
 *   Nosa stores hundreds of Rials);
 * - no payment method or description: the list shows neither, and every
 *   list read reaches the live database (the port leaves them empty).
 */
export const PROFORMAS_SINCE_SQL = `${PROFORMA_ROWS}${PROFORMA_TABLES}WHERE p.pr_Series = @series
  AND p.pr_Date >= CAST(@start AS date)
`;

/**
 * The one series-20 pro-forma with the reference `@reference` (its key as
 * text, as `reference` reads it), dated on or after `@start` — the same row
 * as `PROFORMAS_SINCE_SQL`, one at most, plus (area 2, for the detail page)
 * its payment method's name by LEFT JOIN on `dbo._PaymentMethods`
 * (`pm_Key = pr_PaymentMethodKey`) and its description `pr_Desc`, both as
 * Nosa has them, `NULL` for none. The key is compared as text, so a
 * reference that is not a number never fails the conversion; the series
 * and date bounds narrow the rows first.
 */
export const PROFORMA_BY_REFERENCE_SQL = `${PROFORMA_ROWS},
  CONVERT(nvarchar(max), pm.pm_Name)        AS paymentMethod,
  CONVERT(nvarchar(max), p.pr_Desc)         AS description${PROFORMA_TABLES}LEFT JOIN dbo._PaymentMethods AS pm ON pm.pm_Key = p.pr_PaymentMethodKey
WHERE p.pr_Series = @series
  AND p.pr_Date >= CAST(@start AS date)
  AND CONVERT(varchar(40), p.pr_Key) = @reference
`;

/** One row of `PROFORMAS_SINCE_SQL` or, with its payment columns, of `PROFORMA_BY_REFERENCE_SQL`. */
export interface ProformaRow {
  reference: string;
  number: string;
  date: string;
  validUntil: string | null;
  customerKnown: number;
  detailCode: string | null;
  customerName: string | null;
  finalAmount: string;
  /** Only in `PROFORMA_BY_REFERENCE_SQL`'s row. */
  paymentMethod?: string | null;
  /** Only in `PROFORMA_BY_REFERENCE_SQL`'s row. */
  description?: string | null;
}
