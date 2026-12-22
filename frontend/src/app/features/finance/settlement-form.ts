import { fromIsoCalendarDate, toIsoCalendarDate } from '../../core/date/calendar-date';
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

/** A fixed amount opens grouped, as it is typed; a percentage is never grouped. */
function amountText({ amount, amountKind }: AppSettlementTerm): string {
  if (amount === null) {
    return '';
  }
  return amountKind === 'fixed' ? formatPersianNumber(amount) : toPersianDigits(String(amount));
}

export function toTermRow(term: AppSettlementTerm): TermRowModel {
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

/** What a valid row sends: every field its kind and basis don't use is `null`. */
export function toTermInput(row: TermRowModel): AppSettlementTermInput {
  const usesDate = row.dueBasis === 'date';
  return {
    prepayment: row.kind === 'prepayment',
    amountKind: row.amountKind,
    amount: row.amountKind === 'remainder' ? null : wholeNumber(row.amount),
    methods: METHOD_ORDER.filter((method) => row.methods.includes(method)),
    dueBasis: row.dueBasis,
    dueDate: usesDate && row.dueDate !== null ? toIsoCalendarDate(row.dueDate) : null,
    dueDays: usesDate ? null : wholeNumber(row.dueDays),
    deliveryNumber: followsDelivery(row.dueBasis) ? wholeNumber(row.deliveryNumber) : null,
  };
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
