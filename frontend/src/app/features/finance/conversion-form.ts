import { fromIsoCalendarDate, toIsoCalendarDate } from '../../core/date/calendar-date';
import {
  AppConversionInput,
  AppConversionProposal,
  AppPaymentMethod,
} from '../../core/finance/proformas-gateway';
import { toPersianDigits } from '../../core/i18n/persian-numerals';
import { wholeNumber } from './settlement-form';

/**
 * The conversion dialog's form model (finance area 3, design §5.5) and its mapping to and from the
 * proposal and the conversion the API takes. Amounts are typed as text (Persian or Latin digits,
 * grouped or not) and read by `wholeNumber`; a date is the Jalali field's `Date` at local midnight,
 * crossing HTTP as the ISO day.
 */

/** One firm obligation the conversion makes: its amount and due date are the user's to change. */
export interface FirmRowModel {
  readonly termPosition: number;
  readonly termTitle: string;
  readonly methods: readonly AppPaymentMethod[];
  readonly amount: string;
  readonly dueDate: Date | null;
}

/** One active forecast: how much comes off it, and the date its remainder falls due. */
export interface ShrinkRowModel {
  readonly obligationId: string;
  readonly termTitle: string;
  readonly currentAmount: number;
  readonly shrink: string;
  readonly remainderDueDate: Date | null;
}

export interface ConversionModel {
  readonly firm: FirmRowModel[];
  readonly shrinks: ShrinkRowModel[];
  readonly reason: string;
}

const amountText = (amount: number): string => toPersianDigits(String(amount));

/** A shrink left blank takes nothing off its forecast. */
const shrinkOf = (row: ShrinkRowModel): number | null =>
  row.shrink.trim() === '' ? 0 : wholeNumber(row.shrink);

const sameDay = (date: Date | null, isoDate: string): boolean =>
  date !== null && toIsoCalendarDate(date) === isoDate;

export function toConversionModel(proposal: AppConversionProposal): ConversionModel {
  return {
    firm: proposal.firm.map((firm) => ({
      termPosition: firm.termPosition,
      termTitle: firm.termTitle,
      methods: firm.methods,
      amount: amountText(firm.amount),
      dueDate: fromIsoCalendarDate(firm.dueDate),
    })),
    shrinks: proposal.shrinks.map((shrink) => ({
      obligationId: shrink.obligationId,
      termTitle: shrink.termTitle,
      currentAmount: shrink.currentAmount,
      shrink: amountText(shrink.shrink),
      remainderDueDate: fromIsoCalendarDate(shrink.remainderDueDate),
    })),
    reason: '',
  };
}

/** «جمع تعهد قطعی»: the firm amounts as typed, one not readable counting as nothing. */
export function firmTotal(model: ConversionModel): number {
  return model.firm.reduce((sum, row) => sum + (wholeNumber(row.amount) ?? 0), 0);
}

/** «جمع کاهش پیش‌بینی»: the shrinks as typed, one not readable counting as nothing. */
export function shrinkTotal(model: ConversionModel): number {
  return model.shrinks.reduce((sum, row) => sum + (shrinkOf(row) ?? 0), 0);
}

/** «مبلغ پس از کاهش»: the forecast less its shrink; `null` while the shrink is not readable. */
export function remainingAfter(row: ShrinkRowModel): number | null {
  const shrink = shrinkOf(row);
  return shrink === null ? null : row.currentAmount - shrink;
}

/**
 * Whether any firm amount or date, any shrink or any remainder date differs from the proposal —
 * the one case a reason is required (pinned contract).
 */
export function differsFromProposal(
  model: ConversionModel,
  proposal: AppConversionProposal,
): boolean {
  const firmDiffers = model.firm.some((row, index) => {
    const proposed = proposal.firm[index];
    return wholeNumber(row.amount) !== proposed.amount || !sameDay(row.dueDate, proposed.dueDate);
  });
  const shrinkDiffers = model.shrinks.some((row, index) => {
    const proposed = proposal.shrinks[index];
    return (
      shrinkOf(row) !== proposed.shrink || !sameDay(row.remainderDueDate, proposed.remainderDueDate)
    );
  });
  return firmDiffers || shrinkDiffers;
}

/**
 * What a valid form sends: the proposal's version and the invoice amount it was made from, every
 * firm row and every shrink, the reason trimmed — left out when blank.
 */
export function toConversionInput(
  model: ConversionModel,
  proposal: AppConversionProposal,
): AppConversionInput {
  const reason = model.reason.trim();
  return {
    expectedVersion: proposal.version,
    expectedInvoiceAmount: proposal.invoice.amountForProforma,
    ...(reason === '' ? {} : { reason }),
    firm: model.firm.map((row) => ({
      termPosition: row.termPosition,
      amount: wholeNumber(row.amount) ?? 0,
      dueDate: row.dueDate === null ? '' : toIsoCalendarDate(row.dueDate),
    })),
    shrinks: model.shrinks.map((row) => ({
      obligationId: row.obligationId,
      shrink: shrinkOf(row) ?? 0,
      remainderDueDate:
        row.remainderDueDate === null ? '' : toIsoCalendarDate(row.remainderDueDate),
    })),
  };
}
