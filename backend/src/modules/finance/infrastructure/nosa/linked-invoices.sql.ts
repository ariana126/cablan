import { inRials } from './rial-amount.sql';

/** The sum of the invoice's lines `st` linked to the pro-forma. */
const AMOUNT_FOR_PROFORMA = inRials(`SUM(
    ISNULL(st.str_Price, 0)
    - ISNULL(st.str_DirectDiscount, 0)
    + ISNULL(st.str_DirectTax, 0)
    + ISNULL(st.str_DirectFare, 0))`);

/** The sum of every line of the invoice `s`. */
const TOTAL_AMOUNT = inRials(`ISNULL((
    SELECT SUM(
      ISNULL(whole.str_Price, 0)
      - ISNULL(whole.str_DirectDiscount, 0)
      + ISNULL(whole.str_DirectTax, 0)
      + ISNULL(whole.str_DirectFare, 0))
    FROM dbo._SalesTranses AS whole
    WHERE whole.str_ArtKey = s.sart_ArtKey
  ), 0)`);

/**
 * Every sales invoice dated on or after `@start` linked to a series-20
 * pro-forma (area 3), one row per invoice and pro-forma — design §2's query,
 * verified on the dev stack, plus the invoice's total. Kept as plain SQL so
 * it can be run by hand against Nosa on staging; the adapter has no
 * automated test (no test reaches Nosa).
 *
 * - the link runs line by line through the goods-request slip: invoice line
 *   `_SalesTranses.str_InvTransKey` → goods-issue line `_InvTranses` →
 *   request line `_InvPreTranses.iptr_ProformaTransKey` → pro-forma line
 *   `_ProformaTranses` → `_Proformas`;
 * - header `_SalesArts` (`sart_DocKind = 0`, a sales invoice), its number
 *   `sart_Series` (the number Nosa's screen shows), its date `_Arts.art_Date`;
 * - amount for the pro-forma: its linked lines' price − direct discount +
 *   direct tax + direct fare (NULL as 0); total: the same over every line of
 *   the invoice (`str_ArtKey`); both in whole Rials as text (`inRials`: Nosa
 *   stores hundreds of Rials); keys as text, as the pro-forma's `reference` reads.
 */
const LINKED_INVOICES = `
SELECT
  CONVERT(varchar(40), s.sart_Key)          AS reference,
  CONVERT(nvarchar(40), s.sart_Series)      AS number,
  CONVERT(char(10), a.art_Date, 23)         AS date,
  CONVERT(varchar(40), pr.pr_Key)           AS proformaReference,
  ${AMOUNT_FOR_PROFORMA} AS amountForProforma,
  ${TOTAL_AMOUNT} AS totalAmount
FROM dbo._SalesTranses AS st
JOIN dbo._InvTranses AS it      ON it.itr_Key = st.str_InvTransKey
JOIN dbo._InvPreTranses AS ip   ON ip.iptr_Key = it.itr_InvPreTransKey
JOIN dbo._ProformaTranses AS pt ON pt.prtr_Key = ip.iptr_ProformaTransKey
JOIN dbo._Proformas AS pr       ON pr.pr_Key = pt.prtr_ProformaKey
JOIN dbo._SalesArts AS s        ON s.sart_ArtKey = st.str_ArtKey
JOIN dbo._Arts AS a             ON a.art_Key = s.sart_ArtKey
WHERE pr.pr_Series = @series
  AND s.sart_DocKind = 0
  AND a.art_Date >= CAST(@start AS date)`;

const GROUPED = `
GROUP BY pr.pr_Key, s.sart_Key, s.sart_ArtKey, s.sart_Series, a.art_Date
`;

/** Every linked invoice from the start on — one query for the list, never one per pro-forma. */
export const INVOICES_LINKED_SINCE_SQL = `${LINKED_INVOICES}${GROUPED}`;

/** The same rows for the one pro-forma whose key, as text, is `@reference`. */
export const INVOICES_OF_PROFORMA_SQL = `${LINKED_INVOICES}
  AND CONVERT(varchar(40), pr.pr_Key) = @reference${GROUPED}`;

/** One row of either query. */
export interface LinkedInvoiceRow {
  reference: string;
  number: string | null;
  date: string;
  proformaReference: string;
  amountForProforma: string;
  totalAmount: string;
}
