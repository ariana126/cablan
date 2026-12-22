import { inRials } from './rial-amount.sql';

/** The sum of the invoice's lines `st` no series-20 pro-forma stands behind. */
const UNLINKED_AMOUNT = inRials(`SUM(
    ISNULL(st.str_Price, 0)
    - ISNULL(st.str_DirectDiscount, 0)
    + ISNULL(st.str_DirectTax, 0)
    + ISNULL(st.str_DirectFare, 0))`);

/**
 * Every sales invoice dated on or after `@start` with lines linked to no
 * series-20 pro-forma (area 6), one row per invoice with those lines' total
 * — a partly linked invoice for the rest of it. Plain SQL, to be run by hand
 * against Nosa (no automated test reaches it); run there 2026-12-22, 88 rows
 * in 1.5 seconds.
 *
 * - the header, date and amount as `linked-invoices.sql.ts` reads them, and
 *   the link followed line by line the same way;
 * - the customer as a pro-forma's: `sart_CustKey` is a centre's key
 *   (`_InvCenters`), whose detail account is `_Dets` — never `_Dets` directly.
 */
export const INVOICES_WITHOUT_PROFORMA_SINCE_SQL = `
SELECT
  CONVERT(varchar(40), s.sart_Key)          AS reference,
  CONVERT(nvarchar(40), s.sart_Series)      AS number,
  CONVERT(char(10), a.art_Date, 23)         AS date,
  CASE WHEN d.det_Key IS NULL THEN 0 ELSE 1 END AS customerKnown,
  d.det_Code                                AS detailCode,
  d.det_Name                                AS customerName,
  ${UNLINKED_AMOUNT} AS amount
FROM dbo._SalesArts AS s
JOIN dbo._Arts AS a             ON a.art_Key = s.sart_ArtKey
JOIN dbo._SalesTranses AS st    ON st.str_ArtKey = s.sart_ArtKey
LEFT JOIN dbo._InvCenters AS ic ON ic.ic_Key = s.sart_CustKey
LEFT JOIN dbo._Dets AS d        ON d.det_Key = ic.ic_DetKey
WHERE s.sart_DocKind = 0
  AND a.art_Date >= CAST(@start AS date)
  AND NOT EXISTS (
    SELECT 1
    FROM dbo._InvTranses AS it
    JOIN dbo._InvPreTranses AS ip   ON ip.iptr_Key = it.itr_InvPreTransKey
    JOIN dbo._ProformaTranses AS pt ON pt.prtr_Key = ip.iptr_ProformaTransKey
    JOIN dbo._Proformas AS pr       ON pr.pr_Key = pt.prtr_ProformaKey
    WHERE it.itr_Key = st.str_InvTransKey
      AND pr.pr_Series = @series)
GROUP BY s.sart_Key, s.sart_Series, a.art_Date, d.det_Key, d.det_Code, d.det_Name
`;

/** One row of the query. */
export interface UnlinkedInvoiceRow {
  reference: string;
  number: string | null;
  date: string;
  customerKnown: number;
  detailCode: string | null;
  customerName: string | null;
  amount: string;
}
