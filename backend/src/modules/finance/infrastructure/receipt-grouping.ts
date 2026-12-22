import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ChequeStanding } from '@finance/domain/value/cheque-standing';
import { Receipt, ReceiptCustomer } from '@finance/domain/value/receipt';

/** A credit line on the customer's receivables ledger, as a source reads it. */
export interface ReceiptLine {
  /** The source's reference for the line. */
  readonly reference: string;
  /** What tells one voucher from another. */
  readonly voucherKey: string;
  readonly voucherNumber: string;
  /** The voucher's date. */
  readonly date: CalendarDate;
  readonly customer: ReceiptCustomer;
  readonly description: string | null;
  /** In whole Rial. */
  readonly amount: bigint;
}

/** A received cheque in the voucher where it entered the hand, as a source reads it. */
export interface ReceiptCheque {
  /** The source's reference for the cheque — never one of a line's. */
  readonly reference: string;
  readonly voucherKey: string;
  /** Its customer's detail code. */
  readonly detailCode: string;
  readonly number: string;
  readonly bank: string | null;
  readonly dueDate: CalendarDate;
  /** In whole Rial. */
  readonly amount: bigint;
  /** What became of it since (area 5, design §5.2). */
  readonly standing: ChequeStanding;
}

/** The most lines of one customer in a voucher whose every set is tried (area 5, design §5.1). */
const MAX_LINES_SPLIT = 12;

/**
 * The receipts area 5's design §5.1 reads from a source's credit lines and received
 * cheques, grouped per voucher and customer — what both the Nosa adapter and
 * the in-memory source answer, so the rule is written once:
 *
 * - no cheque of the customer in the voucher: each of its lines is a `cash`
 *   receipt;
 * - exactly one set of its lines (all of them, or some) adds up to its
 *   cheques there: each cheque is a receipt instead of that set (dated as
 *   the voucher, no description), and the lines left over are `cash`;
 * - no such set, or more than one: its lines stay, as `cheque` receipts
 *   marked `chequeMismatch`. A group of more than `MAX_LINES_SPLIT` lines is
 *   only tried whole, so the search stays small.
 *
 * Only amounts are compared. `cheques` holds only those received in their
 * voucher — entering the hand there —, never one merely moved in it. The
 * lines kept are numbered (`lineInVoucher`) when there are several.
 *
 * A cheque may enter the hand again (returned to it, or given again on the
 * same record). It is a receipt in its first voucher alone — by date, then
 * in the order given. In a later one it still counts in the search, so the
 * lines of its return are replaced, by nothing; when that finds no one set,
 * the search is made again without it, so plain cash stays plain cash.
 *
 * Receipts come in the lines' order, a group's cheques in the order given,
 * where the first line they replace stood. A cheque with no line of its
 * customer in its voucher is no receipt.
 */
export function groupReceipts(
  lines: readonly ReceiptLine[],
  cheques: readonly ReceiptCheque[],
): Receipt[] {
  const groups = new Map<string, ReceiptLine[]>();
  for (const line of lines) {
    const key = groupKey(line.voucherKey, line.customer.detailCode);
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  const firstGroups = firstGroupOfEach(cheques, groups);
  return [...groups.entries()].flatMap(([key, group]) => {
    const entered = new Map(
      cheques
        .filter((cheque) => groupKeyOf(cheque) === key)
        .map((cheque) => [cheque.reference, cheque]),
    );
    const received = [...entered.values()].filter(
      (cheque) => firstGroups.get(cheque.reference) === key,
    );
    return receiptsOf(group, [...entered.values()], received);
  });
}

/** The group each cheque is received in: the earliest dated of those with lines, the first given of one day. */
function firstGroupOfEach(
  cheques: readonly ReceiptCheque[],
  groups: ReadonlyMap<string, readonly ReceiptLine[]>,
): Map<string, string> {
  const first = new Map<string, { key: string; date: CalendarDate }>();
  for (const cheque of cheques) {
    const key = groupKeyOf(cheque);
    const date = groups.get(key)?.[0].date;
    if (date === undefined) continue;
    const known = first.get(cheque.reference);
    if (known === undefined || date.isBefore(known.date)) {
      first.set(cheque.reference, { key, date });
    }
  }
  return new Map(
    [...first].map(([reference, { key }]): [string, string] => [
      reference,
      key,
    ]),
  );
}

/** `entered`: every cheque entering the hand in the group's voucher; `received`: those it is the first voucher of. */
function receiptsOf(
  lines: readonly ReceiptLine[],
  entered: readonly ReceiptCheque[],
  received: readonly ReceiptCheque[],
): Receipt[] {
  if (entered.length === 0) return linesKept(lines, false);
  const replaced = linesOfCheques(lines, totalOf(entered));
  if (replaced === null) {
    return received.length < entered.length
      ? receiptsOf(lines, received, received)
      : linesKept(lines, true);
  }
  const place = lines.indexOf(replaced[0]);
  const kept = linesKept(
    lines.filter((line) => !replaced.includes(line)),
    false,
  );
  // Every line before the first replaced one is kept.
  return [
    ...kept.slice(0, place),
    ...received.map((cheque) => chequeReceipt(cheque, lines[0])),
    ...kept.slice(place),
  ];
}

/**
 * The one set of `lines` adding up to `total`, in their order — all of them
 * when they do; `null` when no set does, or more than one, or (short of the
 * whole) when there are too many lines to try.
 */
function linesOfCheques(
  lines: readonly ReceiptLine[],
  total: bigint,
): readonly ReceiptLine[] | null {
  if (totalOf(lines) === total) return lines;
  if (lines.length > MAX_LINES_SPLIT) return null;
  let sets: ReceiptLine[][] = [[]];
  for (const line of lines) {
    sets = [...sets, ...sets.map((set) => [...set, line])];
  }
  const matching = sets.filter(
    (set) => set.length > 0 && totalOf(set) === total,
  );
  return matching.length === 1 ? matching[0] : null;
}

function chequeReceipt(cheque: ReceiptCheque, voucher: ReceiptLine): Receipt {
  return {
    reference: cheque.reference,
    kind: 'cheque',
    customer: voucher.customer,
    date: voucher.date,
    voucherNumber: voucher.voucherNumber,
    lineInVoucher: null,
    description: null,
    cheque: {
      number: cheque.number,
      bank: cheque.bank,
      dueDate: cheque.dueDate,
      standing: cheque.standing,
    },
    amount: cheque.amount,
    chequeMismatch: false,
  };
}

/** The lines that stay receipts, numbered in their order when there are several. */
function linesKept(
  lines: readonly ReceiptLine[],
  mismatch: boolean,
): Receipt[] {
  return lines.map(
    (line, index): Receipt => ({
      reference: line.reference,
      kind: mismatch ? 'cheque' : 'cash',
      customer: line.customer,
      date: line.date,
      voucherNumber: line.voucherNumber,
      lineInVoucher: lines.length > 1 ? index + 1 : null,
      description: line.description,
      cheque: null,
      amount: line.amount,
      chequeMismatch: mismatch,
    }),
  );
}

function groupKeyOf(cheque: ReceiptCheque): string {
  return groupKey(cheque.voucherKey, cheque.detailCode);
}

function groupKey(voucherKey: string, detailCode: string): string {
  return `${voucherKey}\u0000${detailCode}`;
}

function totalOf(items: readonly { readonly amount: bigint }[]): bigint {
  let total = 0n;
  for (const item of items) total += item.amount;
  return total;
}
