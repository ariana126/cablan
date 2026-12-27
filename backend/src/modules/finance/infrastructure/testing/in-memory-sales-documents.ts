import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import {
  ChequeMove,
  ChequePlace,
  chequeStanding,
} from '@finance/domain/value/cheque-standing';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import {
  ProformaLine,
  ProformaLineKind,
} from '@finance/domain/value/proforma-line';
import {
  ProformaCustomer,
  ProformaSummary,
} from '@finance/domain/value/proforma-summary';
import { Receipt, ReceiptCustomer } from '@finance/domain/value/receipt';
import { ReturnPart } from '@finance/domain/value/return-part';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';

import { groupReceipts, ReceiptCheque, ReceiptLine } from '../receipt-grouping';

/** A pro-forma as the sales source holds it — series included. */
export interface HeldProforma {
  readonly series: number;
  readonly number: string;
  readonly date: string;
  readonly validUntil: string | null;
  readonly customer: ProformaCustomer | null;
  readonly finalAmount: bigint;
  /** Nosa's payment method name (`_PaymentMethods.pm_Name`), `null` for none. */
  readonly paymentMethod: string | null;
  /** Nosa's description of it (`pr_Desc`), `null` for none. */
  readonly description: string | null;
}

/**
 * A line of a pro-forma as the sales source holds it, naming its pro-forma
 * by number. A goods line unless `kind` says otherwise; of an adjustment,
 * only `title` and the money are read, `unitPrice` as the line's price.
 */
export interface HeldProformaLine {
  readonly proformaNumber: string;
  readonly kind?: ProformaLineKind;
  readonly title?: string;
  readonly goodsCode: string;
  readonly goodsName: string;
  /** A decimal, unscaled. */
  readonly quantity: string;
  readonly unit: string;
  readonly unitPrice: bigint;
  readonly discount: bigint;
  readonly tax: bigint;
  readonly fare: bigint;
}

/**
 * A sales invoice as the sales source holds it (area 3): its lines naming
 * pro-formas by number — none when it is linked to no pro-forma — and a
 * total that need not be their sum (lines of no pro-forma).
 */
export interface HeldInvoice {
  readonly number: string;
  readonly date: string;
  readonly totalAmount: bigint;
  /** (Area 6) absent or `null` when it matches no detail account. */
  readonly customer?: ProformaCustomer | null;
  readonly lines: readonly {
    readonly proformaNumber: string;
    readonly amount: bigint;
  }[];
}

/** (Area 4) a credit line on a customer's receivables ledger, as the sales source holds it. */
export interface HeldReceiptLine {
  readonly voucherNumber: string;
  /** The voucher's date. */
  readonly date: string;
  readonly customer: ReceiptCustomer;
  readonly description: string | null;
  readonly amount: bigint;
}

/** (Area 5) where a cheque goes next: a place, or out of the books («واگذاری», «عودت به مشتری»). */
export const HELD_CHEQUE_MOVES = [
  'collection',
  'bank',
  'bounced',
  'passed-on',
  'handed-back',
] as const;

export interface HeldChequeMove {
  readonly to: (typeof HELD_CHEQUE_MOVES)[number];
  readonly date: string;
}

/** (Area 4) a received cheque, entered in a voucher for a customer. */
export interface HeldCheque {
  readonly voucherNumber: string;
  readonly number: string;
  readonly bank: string | null;
  readonly dueDate: string;
  readonly detailCode: string;
  readonly amount: bigint;
  /** (Area 5) its moves since it was received, in order; none when still in hand. */
  readonly moves?: readonly HeldChequeMove[];
}

/**
 * (Area 7) a sales return as the sales source holds it: its lines, each
 * naming the invoice it takes back from and the pro-forma behind that — by
 * number, `null` where the source finds none.
 */
export interface HeldReturn {
  readonly number: string;
  readonly date: string;
  readonly customer: ProformaCustomer | null;
  readonly lines: readonly {
    readonly invoiceNumber: string | null;
    readonly proformaNumber: string | null;
    readonly amount: bigint;
  }[];
}

const PROFORMA_SERIES = 20;
const WHOLE_PART = /^-?\d+$/;
const DECIMAL_PART = /^\d+$/;

/**
 * The sales documents in memory, standing in for Nosa wherever finance must
 * not reach it: always on the test stack, where a test runner sets them
 * (`POST /testing/finance/proformas`, `…/invoices`), and on a dev stack that
 * chooses it. It answers as the port promises — series 20, from the start
 * on. An invoice's reference is `inv-<number>`, so a re-seed keeps it; so
 * do a receipt line's and a cheque's (`…/receipts`, area 4), and a return's
 * part (`…/returns`, area 7).
 */
export class InMemorySalesDocuments implements SalesDocuments {
  private held: readonly HeldProforma[] = [];
  private invoices: readonly HeldInvoice[] = [];
  private receiptLines: readonly HeldReceiptLine[] = [];
  private cheques: readonly HeldCheque[] = [];
  private returns: readonly HeldReturn[] = [];
  private proformaLinesHeld: readonly {
    readonly proformaNumber: string;
    readonly line: ProformaLine;
  }[] = [];
  private proformaLinesAvailable = true;

  replaceWith(proformas: readonly HeldProforma[]): void {
    this.held = [...proformas];
  }

  replaceInvoicesWith(invoices: readonly HeldInvoice[]): void {
    this.invoices = [...invoices];
  }

  /** (Area 4) replaces every held receipt line and received cheque. */
  replaceReceiptsWith(
    lines: readonly HeldReceiptLine[],
    cheques: readonly HeldCheque[],
  ): void {
    this.receiptLines = [...lines];
    this.cheques = [...cheques];
  }

  /** (Area 7) replaces every held sales return. */
  replaceReturnsWith(returns: readonly HeldReturn[]): void {
    this.returns = [...returns];
  }

  /** Replaces every held pro-forma line; they outlive a re-seed of the pro-formas. */
  replaceProformaLinesWith(lines: readonly HeldProformaLine[]): void {
    this.proformaLinesHeld = lines.map((held) => ({
      proformaNumber: held.proformaNumber,
      line: proformaLineOf(held),
    }));
  }

  /** While unavailable `proformaLines` alone fails, every other read answers. */
  makeProformaLinesAvailable(available: boolean): void {
    this.proformaLinesAvailable = available;
  }

  clear(): void {
    this.held = [];
    this.invoices = [];
    this.receiptLines = [];
    this.cheques = [];
    this.returns = [];
    this.proformaLinesHeld = [];
    this.proformaLinesAvailable = true;
  }

  /**
   * One entry per invoice dated from the start on and series-20 pro-forma
   * its lines name (by number, the first held with it), those lines summed.
   */
  invoicesLinkedSince(start: FinanceStartDate): Promise<LinkedInvoice[]> {
    const proformas = this.held
      .map((held, index) => ({ held, reference: `in-memory-${index + 1}` }))
      .filter(({ held }) => held.series === PROFORMA_SERIES);
    const linked: LinkedInvoice[] = [];
    for (const invoice of this.invoices) {
      const date = CalendarDate.fromString(invoice.date);
      if (!start.includes(date)) continue;
      const amounts = new Map<string, bigint>();
      for (const line of invoice.lines) {
        const proforma = proformas.find(
          ({ held }) => held.number === line.proformaNumber,
        );
        if (proforma === undefined) continue;
        amounts.set(
          proforma.reference,
          (amounts.get(proforma.reference) ?? 0n) + line.amount,
        );
      }
      for (const [proformaReference, amountForProforma] of amounts) {
        linked.push({
          reference: `inv-${invoice.number}`,
          number: invoice.number,
          date,
          proformaReference,
          amountForProforma,
          totalAmount: invoice.totalAmount,
        });
      }
    }
    return Promise.resolve(linked);
  }

  async invoicesOfProforma(
    reference: string,
    start: FinanceStartDate,
  ): Promise<LinkedInvoice[]> {
    const linked = await this.invoicesLinkedSince(start);
    return linked.filter((invoice) => invoice.proformaReference === reference);
  }

  /** Each invoice from the start on for its total less its linked lines, when that is above 0. */
  invoicesWithoutProformaSince(
    start: FinanceStartDate,
  ): Promise<UnlinkedInvoice[]> {
    return Promise.resolve(
      this.unlinkedParts(start).filter(
        (invoice) => start.includes(invoice.date) && invoice.amount > 0n,
      ),
    );
  }

  async invoicesWithoutProformaOf(
    detailCode: string,
    start: FinanceStartDate,
  ): Promise<UnlinkedInvoice[]> {
    const unlinked = await this.invoicesWithoutProformaSince(start);
    return unlinked.filter(
      (invoice) => invoice.customer?.detailCode === detailCode,
    );
  }

  /** (Area 3b) whatever their date or link. */
  invoicesByReferences(
    references: readonly string[],
    start: FinanceStartDate,
  ): Promise<UnlinkedInvoice[]> {
    const asked = new Set(references);
    return Promise.resolve(
      this.unlinkedParts(start).filter((invoice) =>
        asked.has(invoice.reference),
      ),
    );
  }

  /** Every held invoice, its lines naming a held series-20 pro-forma from the start on taken off its total. */
  private unlinkedParts(start: FinanceStartDate): UnlinkedInvoice[] {
    const linkable = new Set(
      this.since(start).map(({ proforma }) => proforma.number),
    );
    return this.invoices.map((invoice) => ({
      reference: `inv-${invoice.number}`,
      number: invoice.number,
      date: CalendarDate.fromString(invoice.date),
      customer: invoice.customer ?? null,
      amount: invoice.lines
        .filter((line) => linkable.has(line.proformaNumber))
        .reduce((rest, line) => rest - line.amount, invoice.totalAmount),
      totalAmount: invoice.totalAmount,
    }));
  }

  /** (Area 4) the customers' receipts from the start on, grouped as design §5.1 says. */
  receiptsSince(start: FinanceStartDate): Promise<Receipt[]> {
    return Promise.resolve(
      this.receipts().filter((receipt) => start.includes(receipt.date)),
    );
  }

  receiptsOfCustomer(
    detailCode: string,
    start: FinanceStartDate,
  ): Promise<Receipt[]> {
    return Promise.resolve(
      this.receipts().filter(
        (receipt) =>
          receipt.customer.detailCode === detailCode &&
          start.includes(receipt.date),
      ),
    );
  }

  /** Whatever their date and customer. */
  receiptsByReferences(references: readonly string[]): Promise<Receipt[]> {
    const asked = new Set(references);
    return Promise.resolve(
      this.receipts().filter((receipt) => asked.has(receipt.reference)),
    );
  }

  /**
   * Every held line and cheque, grouped: a line is `rcp-<voucher>-<k>` (`k`
   * its 1-based place among the voucher's held lines, in seed order), a
   * cheque `chq-<voucher>-<number>`, so a reseed keeps both references. A
   * cheque's voucher is told by its number alone.
   */
  private receipts(): Receipt[] {
    const places = new Map<string, number>();
    const lines = this.receiptLines.map((line): ReceiptLine => {
      const place = (places.get(line.voucherNumber) ?? 0) + 1;
      places.set(line.voucherNumber, place);
      return {
        reference: `rcp-${line.voucherNumber}-${place}`,
        voucherKey: line.voucherNumber,
        voucherNumber: line.voucherNumber,
        date: CalendarDate.fromString(line.date),
        customer: line.customer,
        description: line.description,
        amount: line.amount,
      };
    });
    const cheques = this.cheques.flatMap((cheque): ReceiptCheque[] => {
      const voucher = lines.find(
        (line) => line.voucherKey === cheque.voucherNumber,
      );
      // No line, no voucher: such a cheque is no receipt (`groupReceipts`).
      if (voucher === undefined) return [];
      const reference = `chq-${cheque.voucherNumber}-${cheque.number}`;
      return [
        {
          reference,
          voucherKey: cheque.voucherNumber,
          detailCode: cheque.detailCode,
          number: cheque.number,
          bank: cheque.bank,
          dueDate: CalendarDate.fromString(cheque.dueDate),
          amount: cheque.amount,
          standing: chequeStanding(
            movesOf(reference, voucher.date, cheque.moves ?? []),
          ),
        },
      ];
    });
    return groupReceipts(lines, cheques);
  }

  /** (Area 7) the parts of every return from the start on. */
  returnsSince(start: FinanceStartDate): Promise<ReturnPart[]> {
    return Promise.resolve(
      this.returnParts(start).filter((part) => start.includes(part.date)),
    );
  }

  async returnsOfCustomer(
    detailCode: string,
    start: FinanceStartDate,
  ): Promise<ReturnPart[]> {
    const parts = await this.returnsSince(start);
    return parts.filter((part) => part.customer?.detailCode === detailCode);
  }

  /** Whatever their date and customer. */
  returnsByReferences(
    references: readonly string[],
    start: FinanceStartDate,
  ): Promise<ReturnPart[]> {
    const asked = new Set(references);
    return Promise.resolve(
      this.returnParts(start).filter((part) => asked.has(part.reference)),
    );
  }

  /**
   * Every held return, its lines of one invoice and pro-forma summed: a part
   * is `ret-<number>-<invoice's number or 0>-<pro-forma's number or 0>`, so a
   * reseed keeps its reference.
   */
  private returnParts(start: FinanceStartDate): ReturnPart[] {
    const proformas = this.since(start).map(({ proforma }) => proforma);
    const parts = new Map<string, ReturnPart>();
    for (const held of this.returns) {
      for (const line of held.lines) {
        const invoice = this.invoices.find(
          ({ number }) => number === line.invoiceNumber,
        );
        const proforma = proformas.find(
          ({ number }) => number === line.proformaNumber,
        );
        const reference = `ret-${held.number}-${invoice?.number ?? 0}-${proforma?.number ?? 0}`;
        parts.set(reference, {
          reference,
          number: held.number,
          date: CalendarDate.fromString(held.date),
          customer: held.customer,
          invoice:
            invoice === undefined
              ? null
              : {
                  reference: `inv-${invoice.number}`,
                  number: invoice.number,
                  date: CalendarDate.fromString(invoice.date),
                },
          proforma:
            proforma === undefined
              ? null
              : { reference: proforma.reference, number: proforma.number },
          amount: (parts.get(reference)?.amount ?? 0n) + line.amount,
        });
      }
    }
    return [...parts.values()];
  }

  /** Without the payment method and description, as the port promises. */
  proformasSince(start: FinanceStartDate): Promise<ProformaSummary[]> {
    return Promise.resolve(
      this.since(start).map(({ proforma }) => ({
        ...proforma,
        paymentTerms: NO_PAYMENT_TERMS,
      })),
    );
  }

  proformaByReference(
    reference: string,
    start: FinanceStartDate,
  ): Promise<ProformaSummary | null> {
    const found = this.since(start).find(
      ({ proforma }) => proforma.reference === reference,
    );
    return Promise.resolve(found?.proforma ?? null);
  }

  proformaLines(
    reference: string,
    start: FinanceStartDate,
  ): Promise<ProformaLine[] | null> {
    if (!this.proformaLinesAvailable) {
      return Promise.reject(
        SalesDataUnavailable.because('the lines are set unavailable'),
      );
    }
    const found = this.since(start).find(
      ({ proforma }) => proforma.reference === reference,
    );
    if (found === undefined) return Promise.resolve(null);
    return Promise.resolve(
      this.proformaLinesHeld
        .filter((held) => held.proformaNumber === found.proforma.number)
        .map((held) => held.line),
    );
  }

  /** The series-20 pro-formas from the start on, each in full. */
  private since(start: FinanceStartDate): { proforma: ProformaSummary }[] {
    return this.held
      .map((held, index) => ({ held, reference: `in-memory-${index + 1}` }))
      .filter(({ held }) => held.series === PROFORMA_SERIES)
      .map(({ held, reference }) => ({
        proforma: {
          reference,
          number: held.number,
          date: CalendarDate.fromString(held.date),
          validUntil:
            held.validUntil === null
              ? null
              : CalendarDate.fromString(held.validUntil),
          customer: held.customer,
          finalAmount: held.finalAmount,
          paymentTerms: {
            method: held.paymentMethod,
            description: held.description,
          },
        },
      }))
      .filter(({ proforma }) => start.includes(proforma.date));
  }
}

function proformaLineOf(held: HeldProformaLine): ProformaLine {
  const money = { discount: held.discount, tax: held.tax, fare: held.fare };
  const additions = held.tax + held.fare - held.discount;
  if (held.kind === 'adjustment') {
    return {
      kind: 'adjustment',
      goods: null,
      title: held.title ?? '',
      quantity: null,
      unit: null,
      unitPrice: null,
      ...money,
      amount: held.unitPrice + additions,
    };
  }
  return {
    kind: 'goods',
    goods: { code: held.goodsCode, name: held.goodsName },
    title: held.goodsName,
    quantity: held.quantity,
    unit: held.unit,
    unitPrice: held.unitPrice,
    ...money,
    amount: priceOf(held.quantity, held.unitPrice) + additions,
  };
}

/** `quantity × unitPrice`, exact: a fraction of a Rial is refused. */
function priceOf(quantity: string, unitPrice: bigint): bigint {
  const parts = quantity.split('.');
  const whole = parts[0];
  const decimals = parts.slice(1).join('');
  if (
    parts.length > 2 ||
    !WHOLE_PART.test(whole) ||
    (parts.length === 2 && !DECIMAL_PART.test(decimals))
  ) {
    throw new Error(`Not a decimal quantity: ${quantity}`);
  }
  const scale = 10n ** BigInt(decimals.length);
  const scaled = BigInt(whole + decimals) * unitPrice;
  if (scaled % scale !== 0n) {
    throw new Error(`${quantity} × ${unitPrice} is not whole Rials`);
  }
  return scaled / scale;
}

/**
 * A held cheque's moves as Nosa would record them (area 5): into the hand on
 * `received`, then for each move out of where it is and into where it goes —
 * `passed-on` and `handed-back` only go out. The nth bounce is
 * `<cheque>-b<n>`.
 */
function movesOf(
  cheque: string,
  received: CalendarDate,
  held: readonly HeldChequeMove[],
): ChequeMove[] {
  const moves: ChequeMove[] = [];
  let bounces = 0;
  const add = (place: ChequePlace, entering: boolean, date: CalendarDate) => {
    const order = moves.length + 1;
    const isBounce = place === 'bounced' && entering;
    if (isBounce) bounces += 1;
    moves.push({
      place,
      entering,
      date,
      order,
      reference: isBounce ? `${cheque}-b${bounces}` : `${cheque}-m${order}`,
    });
  };
  add('hand', true, received);
  let at: ChequePlace | null = 'hand';
  for (const { to, date } of held) {
    const day = CalendarDate.fromString(date);
    if (at !== null) add(at, false, day);
    at = to === 'passed-on' || to === 'handed-back' ? null : to;
    if (at !== null) add(at, true, day);
  }
  return moves;
}

const NO_PAYMENT_TERMS = { method: null, description: null } as const;
