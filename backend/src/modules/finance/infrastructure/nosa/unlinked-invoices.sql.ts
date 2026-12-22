import { inRials } from './rial-amount.sql';

/**
 * Sales invoices with the part of each no series-20 pro-forma dated on or
 * after `@start` stands behind, and their whole total (areas 6 and 3b), one
 * row per invoice. Plain SQL, to be run by hand against Nosa (no automated
 * test reaches it). Run there 2026-12-22 without the condition on the
 * pro-forma's date: invoice 10347 gave 0 of 16,592,000,000 and 5132 gave all
 * of 12,117,600,000.
 *
 * - the header, date and a line's amount as `linked-invoices.sql.ts` reads
 *   them, and the link followed line by line the same way;
 * - a line of a series-20 pro-forma from before `@start` counts as unlinked:
 *   finance cannot see that pro-forma, so could never convert the line;
 * - each line is marked in `line` first, because SQL Server sums no
 *   expression holding a subquery;
 * - the customer as a pro-forma's: `sart_CustKey` is a centre's key
 *   (`_InvCenters`), whose detail account is `_Dets` — never `_Dets` directly.
 *
 * `filter` picks the invoices.
 */
function unlinkedParts(filter: string): string {
  return `
WITH line AS (
  SELECT
    s.sart_Key, s.sart_Series, s.sart_CustKey, a.art_Date,
    ISNULL(st.str_Price, 0)
      - ISNULL(st.str_DirectDiscount, 0)
      + ISNULL(st.str_DirectTax, 0)
      + ISNULL(st.str_DirectFare, 0) AS amount,
    CASE WHEN EXISTS (
      SELECT 1
      FROM dbo._InvTranses AS it
      JOIN dbo._InvPreTranses AS ip   ON ip.iptr_Key = it.itr_InvPreTransKey
      JOIN dbo._ProformaTranses AS pt ON pt.prtr_Key = ip.iptr_ProformaTransKey
      JOIN dbo._Proformas AS pr       ON pr.pr_Key = pt.prtr_ProformaKey
      WHERE it.itr_Key = st.str_InvTransKey
        AND pr.pr_Series = @series
        AND pr.pr_Date >= CAST(@start AS date)
    ) THEN 1 ELSE 0 END AS linked
  FROM dbo._SalesArts AS s
  JOIN dbo._Arts AS a          ON a.art_Key = s.sart_ArtKey
  JOIN dbo._SalesTranses AS st ON st.str_ArtKey = s.sart_ArtKey
  WHERE s.sart_DocKind = 0
    AND ${filter})
SELECT
  CONVERT(varchar(40), line.sart_Key)       AS reference,
  CONVERT(nvarchar(40), line.sart_Series)   AS number,
  CONVERT(char(10), line.art_Date, 23)      AS date,
  CASE WHEN d.det_Key IS NULL THEN 0 ELSE 1 END AS customerKnown,
  d.det_Code                                AS detailCode,
  d.det_Name                                AS customerName,
  ${inRials('SUM(CASE WHEN line.linked = 0 THEN line.amount ELSE 0 END)')} AS amount,
  ${inRials('SUM(line.amount)')} AS totalAmount
FROM line
LEFT JOIN dbo._InvCenters AS ic ON ic.ic_Key = line.sart_CustKey
LEFT JOIN dbo._Dets AS d        ON d.det_Key = ic.ic_DetKey
GROUP BY line.sart_Key, line.sart_Series, line.art_Date, d.det_Key, d.det_Code, d.det_Name
`;
}

/** Every invoice dated on or after `@start`, those with nothing unlinked too: the adapter leaves them out. */
export const INVOICES_WITHOUT_PROFORMA_SINCE_SQL = unlinkedParts(
  'a.art_Date >= CAST(@start AS date)',
);

/** The invoices `@invoiceKeys` (keys joined with commas, digits only, compared as text), whatever their date. */
export const INVOICES_BY_REFERENCES_SQL = unlinkedParts(
  `N',' + @invoiceKeys + N',' LIKE N'%,' + CONVERT(nvarchar(40), s.sart_Key) + N',%'`,
);

/** One row of either query. */
export interface UnlinkedInvoiceRow {
  reference: string;
  number: string | null;
  date: string;
  customerKnown: number;
  detailCode: string | null;
  customerName: string | null;
  amount: string;
  totalAmount: string;
}
