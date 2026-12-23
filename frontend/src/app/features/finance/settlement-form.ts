import { fromIsoCalendarDate, toIsoCalendarDate } from '../../core/date/calendar-date';
import {
  AppInvoiceDueBasis,
  AppInvoiceTerm,
  AppInvoiceTermInput,
} from '../../core/finance/invoices-gateway';
import {
  AppAmountKind,
  AppDelivery,
  AppDueBasis,
  AppPaymentMethod,
  AppSettlementTerm,
  AppSettlementTermInput,
} from '../../core/finance/proformas-gateway';
import {
  formatPersianNumber,
  toLatinDigits,
  toPersianDigits,
} from '../../core/i18n/persian-numerals';
import { METHOD_ORDER } from './settlement-labels';

/**
 * The two settlement dialogs' form models and their mapping to and from what the API reads and
 * takes. Numbers are typed as text (Persian or Latin digits, grouped or not) and read by
 * `wholeNumber`; a date is the Jalali field's `Date` at local midnight, crossing HTTP as the ISO day.
 */

/** «پیش‌پرداخت» or «قسط». */
export type TermKind = 'prepayment' | 'instalment';

/** One row of «ویرایش شرایط تسویه». Fields its kind or basis doesn't use are kept, not sent. */
export interface TermRowModel {
  readonly kind: TermKind;
  readonly amountKind: AppAmountKind;
  readonly amount: string;
  readonly methods: AppPaymentMethod[];
  readonly dueBasis: AppDueBasis;
  readonly dueDate: Date | null;
  readonly dueDays: string;
  /** The delivery's number as the «تحویل» select holds it; `''` while none is chosen. */
  readonly deliveryNumber: string;
}

/** One row of an invoice's own terms (area 3b): always an instalment, with no delivery to follow. */
export interface InvoiceTermRowModel {
  readonly amountKind: AppAmountKind;
  readonly amount: string;
  readonly methods: AppPaymentMethod[];
  readonly dueBasis: AppInvoiceDueBasis;
  readonly dueDate: Date | null;
  readonly dueDays: string;
}

/** What a field lacks, as Signal Forms' `validate` takes it. */
export interface FieldError {
  readonly kind: string;
  readonly message: string;
}

/** One delivery of «ویرایش برنامه تحویل». */
export interface DeliveryRowModel {
  readonly number: number;
  readonly unknown: boolean;
  readonly date: Date | null;
  readonly note: string;
}

/** The API's cap on a delivery's note. */
export const NOTE_MAX_LENGTH = 200;

/** Whether a basis follows a delivery — and so needs one chosen. */
export function followsDelivery(basis: AppDueBasis): boolean {
  return basis === 'after-delivery' || basis === 'after-invoice';
}

/** A whole number ≥ 0 typed in Persian or Latin digits, with or without grouping; else `null`. */
export function wholeNumber(text: string): number | null {
  const plain = toLatinDigits(text).replace(/[,٬\s]/g, '');
  if (!/^\d+$/.test(plain)) {
    return null;
  }
  const value = Number(plain);
  return Number.isSafeInteger(value) ? value : null;
}

/** A new row: an instalment, nothing chosen that a person must decide. */
export function emptyTermRow(): TermRowModel {
  return {
    kind: 'instalment',
    amountKind: 'fixed',
    amount: '',
    methods: [],
    dueBasis: 'after-approval',
    dueDate: null,
    dueDays: '',
    deliveryNumber: '',
  };
}

/** What a term's amount is called, by its kind; «الباقی» has no field. */
export function amountFieldName(kind: AppAmountKind): string {
  return kind === 'percentage' ? 'درصد' : 'مبلغ (ریال)';
}

/** What is wrong with a term's typed amount, or `undefined`; «الباقی» has none to be wrong. */
export function amountError(kind: AppAmountKind, text: string): FieldError | undefined {
  if (kind === 'remainder') {
    return undefined;
  }
  if (text.trim() === '') {
    return { kind: 'required', message: `${amountFieldName(kind)} را وارد کنید.` };
  }
  const amount = wholeNumber(text);
  if (kind === 'percentage') {
    return amount === null || amount < 1 || amount > 100
      ? { kind: 'range', message: 'درصد باید عددی صحیح از ۱ تا ۱۰۰ باشد.' }
      : undefined;
  }
  return amount === null || amount < 1
    ? { kind: 'min', message: 'مبلغ باید عددی صحیح و بیشتر از صفر باشد.' }
    : undefined;
}

/** What is wrong with a term's typed «تعداد روز», or `undefined`. */
export function daysError(text: string): FieldError | undefined {
  if (text.trim() === '') {
    return { kind: 'required', message: 'تعداد روز را وارد کنید.' };
  }
  return wholeNumber(text) === null
    ? { kind: 'pattern', message: 'تعداد روز باید عددی صحیح و نامنفی باشد.' }
    : undefined;
}

/** A term needs a way of being paid. */
export function methodsError(methods: readonly AppPaymentMethod[]): FieldError | undefined {
  return methods.length === 0
    ? { kind: 'required', message: 'روش پرداخت را انتخاب کنید.' }
    : undefined;
}

/** A fixed amount opens grouped, as it is typed; a percentage is never grouped. */
function amountText({
  amount,
  amountKind,
}: Pick<AppSettlementTerm, 'amount' | 'amountKind'>): string {
  if (amount === null) {
    return '';
  }
  return amountKind === 'fixed' ? formatPersianNumber(amount) : toPersianDigits(String(amount));
}

/** A saved term's row, or (area 7b) a proposed one's: what it leaves out is left to the user. */
export function toTermRow(term: AppSettlementTermInput): TermRowModel {
  return {
    kind: term.prepayment ? 'prepayment' : 'instalment',
    amountKind: term.amountKind,
    amount: amountText(term),
    methods: [...term.methods],
    dueBasis: term.dueBasis,
    dueDate: term.dueDate === null ? null : fromIsoCalendarDate(term.dueDate),
    dueDays: term.dueDays === null ? '' : toPersianDigits(String(term.dueDays)),
    deliveryNumber: term.deliveryNumber === null ? '' : String(term.deliveryNumber),
  };
}

/** The amount and the methods of a row as either kind of terms sends them. */
function amountAndMethods(row: Pick<TermRowModel, 'amountKind' | 'amount' | 'methods'>) {
  return {
    amountKind: row.amountKind,
    amount: row.amountKind === 'remainder' ? null : wholeNumber(row.amount),
    methods: METHOD_ORDER.filter((method) => row.methods.includes(method)),
  };
}

/** What a valid row sends: every field its kind and basis don't use is `null`. */
export function toTermInput(row: TermRowModel): AppSettlementTermInput {
  const usesDate = row.dueBasis === 'date';
  return {
    prepayment: row.kind === 'prepayment',
    ...amountAndMethods(row),
    dueBasis: row.dueBasis,
    dueDate: usesDate && row.dueDate !== null ? toIsoCalendarDate(row.dueDate) : null,
    dueDays: usesDate ? null : wholeNumber(row.dueDays),
    deliveryNumber: followsDelivery(row.dueBasis) ? wholeNumber(row.deliveryNumber) : null,
  };
}

/** A new row of an invoice's terms: nothing chosen that a person must decide. */
export function emptyInvoiceTermRow(): InvoiceTermRowModel {
  return {
    amountKind: 'fixed',
    amount: '',
    methods: [],
    dueBasis: 'after-invoice',
    dueDate: null,
    dueDays: '',
  };
}

/** «کل مبلغ در تاریخ فاکتور»: whatever the amount is, in cash, on the invoice's own date. */
export function wholeAmountRow(): InvoiceTermRowModel {
  return {
    ...emptyInvoiceTermRow(),
    amountKind: 'remainder',
    methods: ['cash'],
    dueDays: toPersianDigits('0'),
  };
}

export function toInvoiceTermRow(term: AppInvoiceTerm): InvoiceTermRowModel {
  return {
    amountKind: term.amountKind,
    amount: amountText(term),
    methods: [...term.methods],
    dueBasis: term.dueBasis,
    dueDate: term.dueDate === null ? null : fromIsoCalendarDate(term.dueDate),
    dueDays: term.dueDays === null ? '' : toPersianDigits(String(term.dueDays)),
  };
}

/** What a valid row of an invoice's terms sends: every field its basis doesn't use is `null`. */
export function toInvoiceTermInput(row: InvoiceTermRowModel): AppInvoiceTermInput {
  const usesDate = row.dueBasis === 'date';
  return {
    ...amountAndMethods(row),
    dueBasis: row.dueBasis,
    dueDate: usesDate && row.dueDate !== null ? toIsoCalendarDate(row.dueDate) : null,
    dueDays: usesDate ? null : wholeNumber(row.dueDays),
  };
}

/**
 * What the rows come to so far against the invoice's amount, rounded as the API rounds: each
 * percentage down, except that percentages reaching 100 with no «الباقی» take the amount exactly.
 * «الباقی» is what the others leave, never below zero; a field not yet a number counts as nothing.
 */
export function invoiceTermsTotal(
  rows: readonly Pick<InvoiceTermRowModel, 'amountKind' | 'amount'>[],
  invoiceAmount: number,
): number {
  const typed = (kind: AppAmountKind) =>
    rows.filter((row) => row.amountKind === kind).map((row) => wholeNumber(row.amount) ?? 0);
  const sum = (amounts: readonly number[]) => amounts.reduce((total, amount) => total + amount, 0);
  const hasRemainder = rows.some((row) => row.amountKind === 'remainder');

  const percentages = typed('percentage');
  const ofPercentages =
    !hasRemainder && sum(percentages) === 100
      ? invoiceAmount
      : sum(
          percentages.map((percentage) =>
            Number((BigInt(invoiceAmount) * BigInt(percentage)) / 100n),
          ),
        );
  const total = sum(typed('fixed')) + ofPercentages;
  return hasRemainder ? Math.max(total, invoiceAmount) : total;
}

export function toDeliveryRow(delivery: AppDelivery): DeliveryRowModel {
  return {
    number: delivery.number,
    unknown: delivery.date === null,
    date: delivery.date === null ? null : fromIsoCalendarDate(delivery.date),
    note: delivery.note ?? '',
  };
}

/** A delivery as a save sends it: «تاریخ نامشخص» is a `null` date, a blank note `null`. */
export function toDeliveryInput(row: DeliveryRowModel): AppDelivery {
  const note = row.note.trim();
  return {
    number: row.number,
    date: row.unknown || row.date === null ? null : toIsoCalendarDate(row.date),
    note: note === '' ? null : note,
  };
}
