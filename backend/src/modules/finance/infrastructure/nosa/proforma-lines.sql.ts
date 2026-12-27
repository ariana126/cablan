import { PROFORMA_LINE_AMOUNT } from './proformas-since.sql';
import { inRials } from './rial-amount.sql';

/**
 * The lines of the one series-20 pro-forma with the reference `@reference`,
 * dated on or after `@start`, in Nosa's order. The same bounds as
 * `PROFORMA_BY_REFERENCE_SQL`, so no row means there is no such pro-forma, and
 * one row with a `NULL` `lineKey` a pro-forma without lines. Plain SQL, to be
 * run by hand against Nosa (no automated test reaches it).
 *
 * - `dbo._ProformaTranses`, the lines. The joins are Nosa's own foreign keys:
 *   goods `dbo._Mats` (`mat_Key = prtr_MatKey`; `mat_Code`, `mat_Name`), their
 *   unit `dbo._Units` (`ut_Num = mat_Unit`; `ut_Name`; `ut_Code` is another
 *   number), and an addition or deduction's rule `dbo._SalesAddDeductRules`
 *   (`sadr_Key = prtr_ADRuleKey`; `sadr_Name`, the line's title);
 * - `prtr_TransKind`, from the table's check constraints: 0 goods sold; 1
 *   auxiliary goods, with a quantity and no price; 2 an addition or deduction
 *   by a rule, the only kind without goods or quantity; 3 an adjustment of
 *   another pro-forma's line, with its goods, only in an adjusting document;
 * - the quantity is `prtr_Amount`, in the goods' main unit, unscaled. It is
 *   `money`, whose own text has two decimals, so it is widened to a decimal
 *   first;
 * - `prtr_UnitPrice` is money like the rest (hundreds of Rials). `NULL` stays
 *   `NULL`: Nosa keeps none for a line priced as a whole (`prtr_PriceKind` 1);
 * - the order is `prtr_Order`, spaced so that a line can be put between two:
 *   the key's order differs from it on some pro-formas;
 * - `amount` is the expression `FINAL_AMOUNT` sums (`proformas-since.sql.ts`).
 *   Each line is rounded to whole Rials before the sum here and after it there,
 *   so the two could differ only if a line held a fraction of a Rial: none did
 *   on 2026-12-27.
 *
 * Checked by hand on 2026-12-27, on a dev stack reading Nosa, for four
 * pro-formas (with and without tax, in metres and in kilograms, one whose key
 * order differs): the endpoint's lines matched the raw rows, and their total
 * the detail's `finalAmount`; a series-10 pro-forma and one from before
 * `@start` gave 404. In all 748 lines of every series, quantity × unit price
 * was the price. All were of kind 0, with no discount or fare, so those
 * columns, kinds 1 to 3 and the rule's name have never been seen with data.
 *
 * Not yet checked by hand on staging, nor against Nosa's screen or its printed
 * pro-forma.
 */
export const PROFORMA_LINES_SQL = `
SELECT
  CONVERT(varchar(40), t.prtr_Key)          AS lineKey,
  t.prtr_TransKind                          AS transKind,
  m.mat_Code                                AS goodsCode,
  m.mat_Name                                AS goodsName,
  r.sadr_Name                               AS ruleName,
  CONVERT(varchar(40), CAST(t.prtr_Amount AS decimal(19, 4))) AS quantity,
  u.ut_Name                                 AS unit,
  ${inRials('t.prtr_UnitPrice')} AS unitPrice,
  ${inRials('ISNULL(t.prtr_DirectDiscount, 0)')} AS discount,
  ${inRials('ISNULL(t.prtr_DirectTax, 0)')} AS tax,
  ${inRials('ISNULL(t.prtr_DirectFare, 0)')} AS fare,
  ${inRials(PROFORMA_LINE_AMOUNT)} AS amount
FROM dbo._Proformas AS p
LEFT JOIN dbo._ProformaTranses AS t      ON t.prtr_ProformaKey = p.pr_Key
LEFT JOIN dbo._Mats AS m                 ON m.mat_Key = t.prtr_MatKey
LEFT JOIN dbo._Units AS u                ON u.ut_Num = m.mat_Unit
LEFT JOIN dbo._SalesAddDeductRules AS r  ON r.sadr_Key = t.prtr_ADRuleKey
WHERE p.pr_Series = @series
  AND p.pr_Date >= CAST(@start AS date)
  AND CONVERT(varchar(40), p.pr_Key) = @reference
ORDER BY t.prtr_Order, t.prtr_Key
`;

/** The one row of a pro-forma without lines: `lineKey` is `NULL`. */
interface NoProformaLineRow {
  lineKey: null;
}

/** One line: the quantity a decimal and the money whole Rials, all as text. */
export interface ProformaLineRow {
  lineKey: string;
  transKind: number;
  goodsCode: string | null;
  goodsName: string | null;
  ruleName: string | null;
  quantity: string | null;
  unit: string | null;
  unitPrice: string | null;
  discount: string;
  tax: string;
  fare: string;
  amount: string;
}

export type ProformaLinesRow = ProformaLineRow | NoProformaLineRow;
