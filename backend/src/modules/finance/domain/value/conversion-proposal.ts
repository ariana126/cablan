import { ConversionFirmAmountZero } from '../exceptions/conversion-firm-amount-zero.exception';
import { ConversionFirmTotalMismatch } from '../exceptions/conversion-firm-total-mismatch.exception';
import { ConversionForecastBelowZero } from '../exceptions/conversion-forecast-below-zero.exception';
import {
  ConversionRowsInvalid,
  InvalidConversionRow,
} from '../exceptions/conversion-rows-invalid.exception';
import { ConversionShrinkTotalMismatch } from '../exceptions/conversion-shrink-total-mismatch.exception';
import { SettlementDueDateBeforeProforma } from '../exceptions/settlement-due-date-before-proforma.exception';
import { CalendarDate } from './calendar-date.vo';
import { PaymentMethod, SettlementTerm } from './settlement-term';
import { ResolvedSettlement, ResolvedTerm } from './settlement-terms';

/** An active forecast obligation, as a conversion may shrink it. */
export interface ForecastStanding {
  readonly id: string;
  readonly termPosition: number;
  readonly termTitle: string;
  /** In Rial. */
  readonly amount: bigint;
  readonly dueDate: CalendarDate;
  /** The return decision that put it back (area 7); `null` for a term's own. */
  readonly returnDecisionId: string | null;
}

/** What a proposal is calculated from (design §5.2). */
export interface ProposalInput {
  /** The terms against the final amount now — complete. */
  readonly settlement: ResolvedSettlement;
  readonly approvalDate: CalendarDate;
  /** The invoice's date and its amount for this pro-forma (I). */
  readonly invoice: { readonly date: CalendarDate; readonly amount: bigint };
  /** The prepayment share the pro-forma's active conversions used (U). */
  readonly shareUsed: bigint;
  /** Those returns put back (area 7) in the order to use them: oldest decision first. */
  readonly activeForecasts: readonly ForecastStanding[];
}

/** A firm obligation the proposal makes, one per installment term. */
export interface ProposedFirm {
  readonly termPosition: number;
  readonly termTitle: string;
  readonly amount: bigint;
  readonly dueDate: CalendarDate;
  readonly methods: readonly PaymentMethod[];
}

/** How much an active forecast shrinks, and the date its remainder keeps. */
export interface ProposedShrink {
  readonly obligationId: string;
  readonly termPosition: number;
  readonly termTitle: string;
  readonly currentAmount: bigint;
  readonly shrink: bigint;
  readonly remainingAmount: bigint;
  readonly remainderDueDate: CalendarDate;
}

/** A conversion as Cablan calculates it from the agreement (design §5.2) — never stored. */
export interface ConversionProposal {
  /** I. */
  readonly invoiceAmount: bigint;
  /** s, deducted from the invoice — fixed. */
  readonly prepaymentShare: bigint;
  /** Pp − U, before this invoice. */
  readonly prepaymentShareLeft: bigint;
  /** f = I − s, what becomes firm. */
  readonly convertible: bigint;
  /** In term order; a row rounding to 0 is left out. */
  readonly firm: readonly ProposedFirm[];
  /** Every active forecast in term order, those returns put back last, a shrink of 0 included. */
  readonly shrinks: readonly ProposedShrink[];
  /** min(f, Σ active forecasts) — fixed. */
  readonly shrinkTotal: bigint;
  /** f − the shrink total: firm with no forecast to shrink. */
  readonly surplus: bigint;
}

/** A conversion as the user confirms it (design §5.3). */
export interface ConversionRequest {
  readonly firm: readonly {
    readonly termPosition: number;
    readonly amount: bigint;
    readonly dueDate: CalendarDate;
  }[];
  readonly shrinks: readonly {
    readonly obligationId: string;
    readonly shrink: bigint;
    readonly remainderDueDate: CalendarDate;
  }[];
}

/** A request that passed, and whether it differs from the proposal (a reason is then required). */
export interface AssessedRequest {
  readonly differsFromProposal: boolean;
  /** Every active forecast in term order, one left out of the request shrinking 0, date kept. */
  readonly shrinks: readonly ProposedShrink[];
}

/**
 * The proposal for converting one invoice (design §5.2): the prepayment share
 * `s = min(⌊I × Pp / F⌋, Pp − U)`, `f = I − s` split by the installments'
 * ratio (`⌊f × Aⱼ / Ai⌋`, the rounding remainder on the last installment, a
 * row of 0 left out) — with no installment, one row of `f` dated the invoice
 * date with the last prepayment term's methods; each installment due on its
 * fixed date, the approval date + N, or the invoice date + N for a delivery-
 * or invoice-based term. Each installment's active forecast shrinks by its
 * row down to 0, what it can't absorb passing to the other active forecasts
 * in term order, up to `min(f, Σ active forecasts)`; the rest is surplus.
 * A forecast a return put back (area 7) is no term's own: it takes only what
 * the installments' forecasts can't, after them all.
 */
export function proposeConversion(input: ProposalInput): ConversionProposal {
  const { settlement, invoice } = input;
  const finalAmount = settlement.finalAmount;
  const prepayments = settlement.terms
    .map((resolved, position) => ({ resolved, position }))
    .filter(({ resolved }) => resolved.term.prepayment);
  const installments = settlement.terms
    .map((resolved, position) => ({ resolved, position }))
    .filter(({ resolved }) => !resolved.term.prepayment);
  const prepaymentTotal = sum(
    prepayments.map(({ resolved }) => resolved.resolvedAmount),
  );
  const shareLeft = largerOf(prepaymentTotal - input.shareUsed, 0n);
  const prepaymentShare = smallerOf(
    finalAmount > 0n ? (invoice.amount * prepaymentTotal) / finalAmount : 0n,
    shareLeft,
  );
  const convertible = invoice.amount - prepaymentShare;
  const firm = firmRows(input, convertible, prepayments, installments);
  const forecasts = [
    ...input.activeForecasts
      .filter((forecast) => forecast.returnDecisionId === null)
      .toSorted((left, right) => left.termPosition - right.termPosition),
    ...input.activeForecasts.filter(
      (forecast) => forecast.returnDecisionId !== null,
    ),
  ];
  const shrinkTotal = smallerOf(
    largerOf(convertible, 0n),
    sum(forecasts.map((forecast) => forecast.amount)),
  );
  const shrinks = shrinksFor(forecasts, firm, shrinkTotal);
  return {
    invoiceAmount: invoice.amount,
    prepaymentShare,
    prepaymentShareLeft: shareLeft,
    convertible,
    firm,
    shrinks,
    shrinkTotal,
    surplus: convertible - shrinkTotal,
  };
}

interface PlacedTerm {
  readonly resolved: ResolvedTerm;
  readonly position: number;
}

function firmRows(
  input: ProposalInput,
  convertible: bigint,
  prepayments: readonly PlacedTerm[],
  installments: readonly PlacedTerm[],
): ProposedFirm[] {
  if (convertible <= 0n) return [];
  if (installments.length === 0) {
    const last = prepayments.at(-1)!;
    return [
      {
        termPosition: last.position,
        termTitle: last.resolved.title,
        amount: convertible,
        dueDate: input.invoice.date,
        methods: [...last.resolved.term.methods],
      },
    ];
  }
  const installmentTotal = sum(
    installments.map(({ resolved }) => resolved.resolvedAmount),
  );
  const amounts = installments.map(({ resolved }) =>
    installmentTotal > 0n
      ? (convertible * resolved.resolvedAmount) / installmentTotal
      : 0n,
  );
  amounts[amounts.length - 1] += convertible - sum(amounts);
  return installments
    .map(({ resolved, position }, index) => ({
      termPosition: position,
      termTitle: resolved.title,
      amount: amounts[index],
      dueDate: firmDueOn(resolved.term, input),
      methods: [...resolved.term.methods],
    }))
    .filter((row) => row.amount > 0n);
}

/** Fixed date → it; after approval → approval + N; after a delivery or its invoice → the invoice date + N. */
function firmDueOn(term: SettlementTerm, input: ProposalInput): CalendarDate {
  const due = term.due;
  if (due.basis === 'date') return due.date;
  if (due.basis === 'after-approval') {
    return input.approvalDate.plusDays(due.days);
  }
  return input.invoice.date.plusDays(due.days);
}

function shrinksFor(
  forecasts: readonly ForecastStanding[],
  firm: readonly ProposedFirm[],
  shrinkTotal: bigint,
): ProposedShrink[] {
  const shrinks = forecasts.map((forecast) => {
    const own =
      forecast.returnDecisionId === null
        ? (firm.find((row) => row.termPosition === forecast.termPosition)
            ?.amount ?? 0n)
        : 0n;
    return smallerOf(own, forecast.amount);
  });
  let left = shrinkTotal - sum(shrinks);
  for (const [index, forecast] of forecasts.entries()) {
    if (left <= 0n) break;
    const more = smallerOf(forecast.amount - shrinks[index], left);
    shrinks[index] += more;
    left -= more;
  }
  return forecasts.map((forecast, index) =>
    shrinkOf(forecast, shrinks[index], forecast.dueDate),
  );
}

function shrinkOf(
  forecast: Omit<ForecastStanding, 'returnDecisionId'>,
  shrink: bigint,
  remainderDueDate: CalendarDate,
): ProposedShrink {
  return {
    obligationId: forecast.id,
    termPosition: forecast.termPosition,
    termTitle: forecast.termTitle,
    currentAmount: forecast.amount,
    shrink,
    remainingAmount: forecast.amount - shrink,
    remainderDueDate,
  };
}

/**
 * Checks a request against its proposal, in the contract's order (its checks
 * 9–14): firm rows exactly the proposal's term positions and shrinks only
 * active forecasts, each once (`ConversionRowsInvalid`, a validation error);
 * a firm amount above 0; no firm due date or remainder date before the
 * pro-forma's date; the firm amounts adding up to `f`; no forecast below 0;
 * the shrinks adding up to the fixed total. An active forecast the request
 * leaves out shrinks 0, its date kept. Whether a reason is needed is the
 * caller's: `differsFromProposal`.
 */
export function assessConversionRequest(
  proposal: ConversionProposal,
  request: ConversionRequest,
  proformaDate: CalendarDate,
  reference: string,
): AssessedRequest {
  assertRows(proposal, request, reference);
  if (request.firm.some((row) => row.amount <= 0n)) {
    throw new ConversionFirmAmountZero(reference);
  }
  if (
    request.firm.some((row) => row.dueDate.isBefore(proformaDate)) ||
    request.shrinks.some((row) => row.remainderDueDate.isBefore(proformaDate))
  ) {
    throw new SettlementDueDateBeforeProforma(reference);
  }
  if (sum(request.firm.map((row) => row.amount)) !== proposal.convertible) {
    throw new ConversionFirmTotalMismatch(reference, proposal.convertible);
  }
  const shrinks = proposal.shrinks.map((proposed) => {
    const asked = request.shrinks.find(
      (row) => row.obligationId === proposed.obligationId,
    );
    const forecast = {
      id: proposed.obligationId,
      termPosition: proposed.termPosition,
      termTitle: proposed.termTitle,
      amount: proposed.currentAmount,
      dueDate: proposed.remainderDueDate,
    };
    return asked === undefined
      ? shrinkOf(forecast, 0n, proposed.remainderDueDate)
      : shrinkOf(forecast, asked.shrink, asked.remainderDueDate);
  });
  if (shrinks.some((row) => row.remainingAmount < 0n)) {
    throw new ConversionForecastBelowZero(reference);
  }
  if (sum(shrinks.map((row) => row.shrink)) !== proposal.shrinkTotal) {
    throw new ConversionShrinkTotalMismatch(reference, proposal.shrinkTotal);
  }
  return {
    differsFromProposal:
      firmDiffers(proposal, request) || shrinksDiffer(proposal, shrinks),
    shrinks,
  };
}

function assertRows(
  proposal: ConversionProposal,
  request: ConversionRequest,
  reference: string,
): void {
  const errors: InvalidConversionRow[] = [];
  const positions = request.firm.map((row) => row.termPosition);
  const proposed = proposal.firm.map((row) => row.termPosition);
  if (
    new Set(positions).size !== positions.length ||
    positions.length !== proposed.length ||
    positions.some((position) => !proposed.includes(position))
  ) {
    errors.push({
      field: 'firm',
      message: `firm must hold exactly the term positions ${proposed.join(', ')}, once each`,
    });
  }
  const ids = request.shrinks.map((row) => row.obligationId);
  const forecasts = new Set(proposal.shrinks.map((row) => row.obligationId));
  if (
    new Set(ids).size !== ids.length ||
    ids.some((id) => !forecasts.has(id))
  ) {
    errors.push({
      field: 'shrinks',
      message: 'shrinks must name active forecasts only, once each',
    });
  }
  if (errors.length > 0) throw new ConversionRowsInvalid(reference, errors);
}

function firmDiffers(
  proposal: ConversionProposal,
  request: ConversionRequest,
): boolean {
  return request.firm.some((row) => {
    const proposed = proposal.firm.find(
      (each) => each.termPosition === row.termPosition,
    )!;
    return (
      proposed.amount !== row.amount || !proposed.dueDate.equals(row.dueDate)
    );
  });
}

function shrinksDiffer(
  proposal: ConversionProposal,
  shrinks: readonly ProposedShrink[],
): boolean {
  return shrinks.some((row, index) => {
    const proposed = proposal.shrinks[index];
    return (
      proposed.shrink !== row.shrink ||
      !proposed.remainderDueDate.equals(row.remainderDueDate)
    );
  });
}

function sum(amounts: readonly bigint[]): bigint {
  return amounts.reduce((total, amount) => total + amount, 0n);
}

function smallerOf(left: bigint, right: bigint): bigint {
  return left < right ? left : right;
}

function largerOf(left: bigint, right: bigint): bigint {
  return left > right ? left : right;
}
