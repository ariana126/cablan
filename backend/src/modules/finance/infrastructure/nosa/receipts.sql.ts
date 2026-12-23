import { inRials } from './rial-amount.sql';

/**
 * Area 4's receipts as Nosa holds them (design §2, §5.1) — three plain SQL
 * reads per question: the customers' credit lines, the cheques received in
 * the same vouchers, and (area 5) those cheques' moves since. `groupReceipts`
 * then groups them per voucher and customer. Kept as plain SQL so each can be run by hand against Nosa on
 * staging; no automated test reaches Nosa (ADR 0012).
 *
 * - a receipt line: a **credit** line (`tr_Cre > 0`) of `dbo._Transes` on the
 *   receivables account `1/103/01/01` «حسابهای دریافتنی تجاری»
 *   (`_Accs.acc_Code`), its customer the line's detail account
 *   (`tr_Det1Key` → `_Dets`; a line without one is no customer's receipt and
 *   is not read), its voucher `_Arts` (`art_Num`, dated `art_Date`), its
 *   description `tr_Desc` trimmed (blank as NULL), its amount `tr_Cre`.
 *   A line in a sales return's own voucher (`_SalesArts.sart_DocKind = 1`)
 *   is left out (area 7, design §5.1): a return credits the customer on the
 *   same account, but no money came in. No sales document of kind 0 has such
 *   a line. Run on Nosa on 2026-12-22 over the lines since 2026-09-01, the
 *   condition drops exactly one of 785: return 7811;
 * - a received cheque: `dbo._CFCDocs` with `cfcd_Type = 0`, its customer
 *   `cfcd_DetKey`, on the line of the voucher where it **enters the hand** —
 *   a debit (`tr_Deb > 0`, `tr_CFCDocKey`, `tr_CFCDocRel = 2`) on
 *   `1/103/02/02` «اسناد دریافتنی تجاری نزد صندوق». A cheque sent to the
 *   bank, or bounced, in a voucher was not received there (area 5, design
 *   §5.1). Number `cfcd_Num`, due date `cfcd_Date`, amount `cfcd_Amount`;
 * - amounts are `money` in hundreds of Rials, read in whole Rials as text
 *   (`inRials`), as area 0 reads a pro-forma's; keys as text.
 *
 * `cfcd_BankName` is empty on every received cheque (mapped 2026-12-22), so
 * the bank is answered as NULL.
 *
 * Each read is bounded the same way on both: from the start date on
 * (`@start`, the voucher's date, never a cheque's due date), for one
 * customer (`@detailCode`), or — by references — the vouchers and customers
 * holding a line or a cheque asked for (`@lineKeys`, `@chequeKeys`: keys
 * joined with commas, digits only, compared as text), whatever their date.
 */

const RECEIVABLES_ACCOUNT = `N'1/103/01/01'`;

/** Where a cheque is once received, until it is passed on or sent to be collected. */
const HAND_ACCOUNT = `N'1/103/02/02'`;

const LINES = `
SELECT
  CONVERT(varchar(40), t.tr_Key)                         AS lineKey,
  CONVERT(varchar(40), a.art_Key)                        AS voucherKey,
  CONVERT(nvarchar(40), a.art_Num)                       AS voucherNumber,
  CONVERT(char(10), a.art_Date, 23)                      AS date,
  d.det_Code                                             AS detailCode,
  d.det_Name                                             AS customerName,
  NULLIF(LTRIM(RTRIM(t.tr_Desc)), N'')                   AS description,
  ${inRials('t.tr_Cre')} AS amount
FROM dbo._Transes AS t
JOIN dbo._Accs AS acc ON acc.acc_Key = t.tr_AccKey
JOIN dbo._Arts AS a   ON a.art_Key = t.tr_ArtKey
JOIN dbo._Dets AS d   ON d.det_Key = t.tr_Det1Key
WHERE acc.acc_Code = ${RECEIVABLES_ACCOUNT}
  AND t.tr_Cre > 0
  AND NOT EXISTS (
    SELECT 1 FROM dbo._SalesArts AS returned
    WHERE returned.sart_ArtKey = a.art_Key AND returned.sart_DocKind = 1)`;

const LINES_ORDER = `
ORDER BY a.art_Date, a.art_Num, t.tr_Key`;

const CHEQUES = `
SELECT
  CONVERT(varchar(40), c.cfcd_Key)                            AS chequeKey,
  CONVERT(varchar(40), a.art_Key)                             AS voucherKey,
  d.det_Code                                                  AS detailCode,
  CONVERT(nvarchar(40), c.cfcd_Num)                           AS number,
  CAST(NULL AS nvarchar(100))                                 AS bank,
  CONVERT(char(10), c.cfcd_Date, 23)                          AS dueDate,
  ${inRials('c.cfcd_Amount')} AS amount
FROM dbo._CFCDocs AS c
JOIN dbo._Transes AS dl ON dl.tr_CFCDocKey = c.cfcd_Key
                       AND dl.tr_CFCDocRel = 2
                       AND dl.tr_Deb > 0
JOIN dbo._Accs AS acc   ON acc.acc_Key = dl.tr_AccKey
                       AND acc.acc_Code = ${HAND_ACCOUNT}
JOIN dbo._Arts AS a     ON a.art_Key = dl.tr_ArtKey
JOIN dbo._Dets AS d     ON d.det_Key = c.cfcd_DetKey
WHERE c.cfcd_Type = 0`;

const CHEQUES_ORDER = `
ORDER BY a.art_Date, a.art_Num, c.cfcd_Num, c.cfcd_Key`;

const SINCE = `
  AND a.art_Date >= CAST(@start AS date)`;

const OF_CUSTOMER = `${SINCE}
  AND d.det_Code = @detailCode`;

/**
 * The vouchers and customers (`voucher`, `customer`: the row's voucher key
 * and `_Dets` key) holding an asked line of the receivables ledger, or an
 * asked cheque received there.
 */
function holdingAsked(voucher: string, customer: string): string {
  return `
  AND EXISTS (
    SELECT 1
    FROM dbo._Transes AS asked
    WHERE asked.tr_ArtKey = ${voucher}
      AND asked.tr_Det1Key = ${customer}
      AND N',' + @lineKeys + N',' LIKE N'%,' + CONVERT(nvarchar(40), asked.tr_Key) + N',%'
    UNION ALL
    SELECT 1
    FROM dbo._CFCDocs AS askedCheque
    JOIN dbo._Transes AS askedLine ON askedLine.tr_CFCDocKey = askedCheque.cfcd_Key
                                  AND askedLine.tr_CFCDocRel = 2
                                  AND askedLine.tr_Deb > 0
    JOIN dbo._Accs AS askedAcc ON askedAcc.acc_Key = askedLine.tr_AccKey
                              AND askedAcc.acc_Code = ${HAND_ACCOUNT}
    WHERE askedLine.tr_ArtKey = ${voucher}
      AND askedCheque.cfcd_DetKey = ${customer}
      AND askedCheque.cfcd_Type = 0
      AND N',' + @chequeKeys + N',' LIKE N'%,' + CONVERT(nvarchar(40), askedCheque.cfcd_Key) + N',%'
  )`;
}

/** Every customer's receipt lines from the start on — one query for the list, never one per customer. */
export const RECEIPT_LINES_SINCE_SQL = `${LINES}${SINCE}${LINES_ORDER}`;
/** The received cheques of the same vouchers. */
export const RECEIPT_CHEQUES_SINCE_SQL = `${CHEQUES}${SINCE}${CHEQUES_ORDER}`;

/** One customer's (`@detailCode`) receipt lines from the start on. */
export const RECEIPT_LINES_OF_CUSTOMER_SQL = `${LINES}${OF_CUSTOMER}${LINES_ORDER}`;
/** That customer's received cheques in the same vouchers. */
export const RECEIPT_CHEQUES_OF_CUSTOMER_SQL = `${CHEQUES}${OF_CUSTOMER}${CHEQUES_ORDER}`;

/** The receipt lines of every voucher and customer holding an asked line or cheque, any date. */
export const RECEIPT_LINES_BY_REFERENCES_SQL = `${LINES}${holdingAsked('t.tr_ArtKey', 't.tr_Det1Key')}${LINES_ORDER}`;
/** The received cheques of those vouchers and customers. */
export const RECEIPT_CHEQUES_BY_REFERENCES_SQL = `${CHEQUES}${holdingAsked('dl.tr_ArtKey', 'c.cfcd_DetKey')}${CHEQUES_ORDER}`;

/**
 * What became of the received cheques (area 5, design §2): every move of
 * their records, and of every other record of the same customer, number and
 * amount — a cheque passed on that bounced is entered again as a new
 * record (`ChequeMoves` tells which count). A cheque with no number still
 * matches itself, by its key. A move is a line carrying the
 * cheque, a debit when it enters an account and a credit when it leaves;
 * `tr_CFCDocRel` is 1 on the bank account and 2 on the others. `received`
 * bounds which received cheques are asked for.
 */
function chequeMoves(received: string): string {
  return `
SELECT
  CONVERT(varchar(40), c.cfcd_Key)        AS chequeKey,
  d.det_Code                              AS detailCode,
  CONVERT(nvarchar(40), c.cfcd_Num)       AS number,
  ${inRials('c.cfcd_Amount')} AS amount,
  CONVERT(varchar(40), t.tr_Key)          AS moveKey,
  CONVERT(char(10), a.art_Date, 23)       AS date,
  acc.acc_Code                            AS account,
  CASE WHEN t.tr_Deb > 0 THEN 1 ELSE 0 END AS entering
FROM dbo._CFCDocs AS c
JOIN dbo._Dets AS d    ON d.det_Key = c.cfcd_DetKey
JOIN dbo._Transes AS t ON t.tr_CFCDocKey = c.cfcd_Key
                      AND t.tr_CFCDocRel IN (1, 2)
JOIN dbo._Accs AS acc  ON acc.acc_Key = t.tr_AccKey
JOIN dbo._Arts AS a    ON a.art_Key = t.tr_ArtKey
WHERE c.cfcd_Type = 0
  AND EXISTS (
    SELECT 1
    FROM dbo._CFCDocs AS r
    JOIN dbo._Transes AS rt ON rt.tr_CFCDocKey = r.cfcd_Key
                           AND rt.tr_CFCDocRel = 2
                           AND rt.tr_Deb > 0
    JOIN dbo._Accs AS ra    ON ra.acc_Key = rt.tr_AccKey
                           AND ra.acc_Code = ${HAND_ACCOUNT}
    JOIN dbo._Arts AS rv    ON rv.art_Key = rt.tr_ArtKey
    WHERE r.cfcd_Type = 0
      AND (r.cfcd_Key = c.cfcd_Key
        OR (r.cfcd_DetKey = c.cfcd_DetKey
          AND r.cfcd_Num = c.cfcd_Num
          AND r.cfcd_Amount = c.cfcd_Amount))
      AND ${received}
  )`;
}

const RECEIVED_SINCE = `rv.art_Date >= CAST(@start AS date)`;

/** The moves of every cheque received from the start on. */
export const RECEIPT_CHEQUE_MOVES_SINCE_SQL = chequeMoves(RECEIVED_SINCE);
/** One customer's (`@detailCode`). */
export const RECEIPT_CHEQUE_MOVES_OF_CUSTOMER_SQL = `${chequeMoves(RECEIVED_SINCE)}
  AND d.det_Code = @detailCode`;
/** The moves of the cheques `@chequeKeys`, received on any date. */
export const RECEIPT_CHEQUE_MOVES_BY_REFERENCES_SQL = chequeMoves(
  `N',' + @chequeKeys + N',' LIKE N'%,' + CONVERT(nvarchar(40), r.cfcd_Key) + N',%'`,
);

/** A receipt line as the SQL answers it: keys, numbers and amounts as text. */
export interface ReceiptLineRow {
  lineKey: string;
  voucherKey: string;
  voucherNumber: string;
  date: string;
  detailCode: string | null;
  customerName: string | null;
  description: string | null;
  amount: string;
}

/** A received cheque as the SQL answers it. */
export interface ReceiptChequeRow {
  chequeKey: string;
  voucherKey: string;
  detailCode: string | null;
  number: string | null;
  bank: string | null;
  dueDate: string;
  amount: string;
}

/** (Area 5) one move of a cheque record as the SQL answers it: a debit enters the account, a credit leaves it. */
export interface ReceiptChequeMoveRow {
  chequeKey: string;
  detailCode: string | null;
  number: string | null;
  amount: string;
  moveKey: string;
  date: string;
  account: string;
  entering: 0 | 1;
}
