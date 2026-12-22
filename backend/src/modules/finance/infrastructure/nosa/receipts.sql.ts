import { inRials } from './rial-amount.sql';

/**
 * Area 4's receipts as Nosa holds them (design §2, §5.1) — two plain SQL
 * reads per question, the customers' credit lines and the received cheques
 * of the same vouchers, which `groupReceipts` then groups per voucher and
 * customer. Kept as plain SQL so each can be run by hand against Nosa on
 * staging; no automated test reaches Nosa (ADR 0012).
 *
 * - a receipt line: a **credit** line (`tr_Cre > 0`) of `dbo._Transes` on the
 *   receivables account `1/103/01/01` «حسابهای دریافتنی تجاری»
 *   (`_Accs.acc_Code`), its customer the line's detail account
 *   (`tr_Det1Key` → `_Dets`; a line without one is no customer's receipt and
 *   is not read), its voucher `_Arts` (`art_Num`, dated `art_Date`), its
 *   description `tr_Desc` trimmed (blank as NULL), its amount `tr_Cre`;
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
  AND t.tr_Cre > 0`;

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
