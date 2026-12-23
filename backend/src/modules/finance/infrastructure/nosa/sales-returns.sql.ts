import { inRials } from './rial-amount.sql';

/**
 * Sales returns, one row per return, invoice and pro-forma it takes from
 * (area 7, design §5.1), the lines of the three summed. Plain SQL, to be run
 * by hand against Nosa (no automated test reaches it). Run there on
 * 2026-12-22 it gave 17,553,270,000 for invoice 10259 and 4,422,500,000 for
 * 10263.
 *
 * - a return is a sales document of kind 1 (`sart_DocKind`), its number
 *   `sart_Series`, dated by its voucher; a line's amount is read as an
 *   invoice line's (`linked-invoices.sql.ts`);
 * - the original line is followed through the warehouse: the return line's
 *   movement (`str_InvTransKey`) names the issue it reverses
 *   (`itr_DiffRefKey`), whose sales line is the invoice's. Every step is a
 *   LEFT JOIN: a return whose original is not found keeps a row with no
 *   invoice;
 * - the pro-forma is the one the issue was made for, of series 20 and dated
 *   on or after `@start`; any other counts as none, as for an invoice's
 *   unlinked part;
 * - the customer as an invoice's (`unlinked-invoices.sql.ts`).
 *
 * `returned` picks the returns, `customer` their customer.
 */
function returnParts(returned: string, customer = ''): string {
  return `
WITH line AS (
  SELECT
    r.sart_Key     AS returnKey,
    r.sart_Series  AS returnNumber,
    r.sart_CustKey,
    ra.art_Date    AS returnDate,
    i.sart_Key     AS invoiceKey,
    i.sart_Series  AS invoiceNumber,
    ia.art_Date    AS invoiceDate,
    pr.pr_Key      AS proformaKey,
    pr.pr_Num      AS proformaNumber,
    ISNULL(rt.str_Price, 0)
      - ISNULL(rt.str_DirectDiscount, 0)
      + ISNULL(rt.str_DirectTax, 0)
      + ISNULL(rt.str_DirectFare, 0) AS amount
  FROM dbo._SalesArts AS r
  JOIN dbo._Arts AS ra                 ON ra.art_Key = r.sart_ArtKey
  JOIN dbo._SalesTranses AS rt         ON rt.str_ArtKey = r.sart_ArtKey
  LEFT JOIN dbo._InvTranses AS back    ON back.itr_Key = rt.str_InvTransKey
  LEFT JOIN dbo._InvTranses AS issue   ON issue.itr_Key = back.itr_DiffRefKey
  LEFT JOIN dbo._SalesTranses AS it    ON it.str_InvTransKey = issue.itr_Key
  LEFT JOIN dbo._SalesArts AS i        ON i.sart_ArtKey = it.str_ArtKey
                                      AND i.sart_DocKind = 0
  LEFT JOIN dbo._Arts AS ia            ON ia.art_Key = i.sart_ArtKey
  LEFT JOIN dbo._InvPreTranses AS ip   ON ip.iptr_Key = issue.itr_InvPreTransKey
  LEFT JOIN dbo._ProformaTranses AS pt ON pt.prtr_Key = ip.iptr_ProformaTransKey
  LEFT JOIN dbo._Proformas AS pr       ON pr.pr_Key = pt.prtr_ProformaKey
                                      AND pr.pr_Series = @series
                                      AND pr.pr_Date >= CAST(@start AS date)
  WHERE r.sart_DocKind = 1
    AND ${returned})
SELECT
  CONVERT(varchar(40), line.returnKey)        AS returnKey,
  CONVERT(nvarchar(40), line.returnNumber)    AS number,
  CONVERT(char(10), line.returnDate, 23)      AS date,
  CASE WHEN d.det_Key IS NULL THEN 0 ELSE 1 END AS customerKnown,
  d.det_Code                                  AS detailCode,
  d.det_Name                                  AS customerName,
  CONVERT(varchar(40), line.invoiceKey)       AS invoiceKey,
  CONVERT(nvarchar(40), line.invoiceNumber)   AS invoiceNumber,
  CONVERT(char(10), line.invoiceDate, 23)     AS invoiceDate,
  CONVERT(varchar(40), line.proformaKey)      AS proformaKey,
  CONVERT(nvarchar(40), line.proformaNumber)  AS proformaNumber,
  ${inRials('SUM(line.amount)')} AS amount
FROM line
LEFT JOIN dbo._InvCenters AS ic ON ic.ic_Key = line.sart_CustKey
LEFT JOIN dbo._Dets AS d        ON d.det_Key = ic.ic_DetKey${customer}
GROUP BY
  line.returnKey, line.returnNumber, line.returnDate,
  line.invoiceKey, line.invoiceNumber, line.invoiceDate,
  line.proformaKey, line.proformaNumber,
  d.det_Key, d.det_Code, d.det_Name
`;
}

const SINCE = 'ra.art_Date >= CAST(@start AS date)';

/** Every return dated on or after `@start`. */
export const RETURNS_SINCE_SQL = returnParts(SINCE);

/** One customer's (`@detailCode`). */
export const RETURNS_OF_CUSTOMER_SQL = returnParts(
  SINCE,
  `
WHERE d.det_Code = @detailCode`,
);

/** The parts of the returns `@returnKeys` (keys joined with commas, digits only, compared as text), whatever their date. */
export const RETURNS_BY_REFERENCES_SQL = returnParts(
  `N',' + @returnKeys + N',' LIKE N'%,' + CONVERT(nvarchar(40), r.sart_Key) + N',%'`,
);

/** One row of any of them: keys, numbers and the amount as text; the invoice's and the pro-forma's `null` together when there is none. */
export interface ReturnPartRow {
  returnKey: string;
  number: string | null;
  date: string;
  customerKnown: number;
  detailCode: string | null;
  customerName: string | null;
  invoiceKey: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  proformaKey: string | null;
  proformaNumber: string | null;
  amount: string;
}
