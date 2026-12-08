/**
 * Every series-20 pro-forma dated on or after `@start`, one row each, in one
 * query (ADR 0012: never a query per row). Kept whole in this constant so it
 * can be run by hand against Nosa when the mapping is checked on staging —
 * the adapter has no automated test (no test reaches Nosa).
 *
 * - header `dbo._Proformas`; customer by LEFT JOIN on `dbo._Dets`, so a
 *   pro-forma whose customer matches no detail account is kept
 *   (`customerKnown` 0);
 * - final amount: the sum of its lines' price − direct discount + direct tax
 *   + direct fare (each NULL read as 0), as an exact whole number in text —
 *   never through a float.
 */
export const PROFORMAS_SINCE_SQL = `
SELECT
  CONVERT(varchar(40), p.pr_Key)            AS reference,
  CONVERT(nvarchar(40), p.pr_Num)           AS number,
  CONVERT(char(10), p.pr_Date, 23)          AS date,
  CONVERT(char(10), p.pr_ValidityDate, 23)  AS validUntil,
  CASE WHEN d.det_Key IS NULL THEN 0 ELSE 1 END AS customerKnown,
  d.det_Code                                AS detailCode,
  d.det_Name                                AS customerName,
  CONVERT(varchar(40), CAST(ISNULL((
    SELECT SUM(
      ISNULL(t.prtr_Price, 0)
      - ISNULL(t.prtr_DirectDiscount, 0)
      + ISNULL(t.prtr_DirectTax, 0)
      + ISNULL(t.prtr_DirectFare, 0))
    FROM dbo._ProformaTranses AS t
    WHERE t.prtr_ProformaKey = p.pr_Key
  ), 0) AS decimal(38, 0)))                 AS finalAmount
FROM dbo._Proformas AS p
LEFT JOIN dbo._Dets AS d ON d.det_Key = p.pr_CustKey
WHERE p.pr_Series = @series
  AND p.pr_Date >= CAST(@start AS date)
`;

/** One row of `PROFORMAS_SINCE_SQL`. */
export interface ProformaRow {
  reference: string;
  number: string;
  date: string;
  validUntil: string | null;
  customerKnown: number;
  detailCode: string | null;
  customerName: string | null;
  finalAmount: string;
}
