import { ProformaStatusState } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import {
  Delivery,
  DeliverySchedule,
} from '@finance/domain/value/delivery-schedule';
import { InvoiceConversion } from '@finance/domain/value/invoice-conversion';
import {
  Obligation,
  OBLIGATION_KINDS,
  OBLIGATION_OUT_REASONS,
  OBLIGATION_STATES,
} from '@finance/domain/value/obligation';
import {
  LINK_KINDS,
  ProformaLinkRemoval,
  ProformaLinkView,
} from '@finance/domain/value/proforma-link';
import { ProformaMove } from '@finance/domain/value/proforma-move';
import {
  PROFORMA_HISTORY_MOVES,
  PROFORMA_STATUS_NAMES,
  ProformaHistoryMove,
  ProformaStatusName,
} from '@finance/domain/value/proforma-status-name';
import {
  PAYMENT_METHODS,
  PaymentMethod,
  SettlementTerm,
  TermAmount,
  TermDue,
} from '@finance/domain/value/settlement-term';
import { SettlementTerms } from '@finance/domain/value/settlement-terms';
import { Prisma } from '@prisma/client';

/** What a record is loaded with: its history, terms and obligations in their order, its deliveries. */
export const PROFORMA_RECORD_INCLUDE = {
  moves: { orderBy: { position: 'asc' } },
  terms: { orderBy: { position: 'asc' } },
  deliveries: { orderBy: { number: 'asc' } },
  obligations: { orderBy: { position: 'asc' } },
  conversions: {
    orderBy: { position: 'asc' },
    include: { shrinks: { orderBy: { position: 'asc' } } },
  },
  links: { orderBy: { position: 'asc' } },
} satisfies Prisma.ProformaStatusRecordInclude;

export type ProformaStatusRecordRow = Prisma.ProformaStatusRecordGetPayload<{
  include: typeof PROFORMA_RECORD_INCLUDE;
}>;
export type ProformaStatusMoveRow = Prisma.ProformaStatusMoveGetPayload<object>;
export type ProformaSettlementTermRow =
  Prisma.ProformaSettlementTermGetPayload<object>;
export type ProformaDeliveryRow = Prisma.ProformaDeliveryGetPayload<object>;
export type ProformaObligationRow = Prisma.ProformaObligationGetPayload<object>;
export type ProformaLinkRow = Prisma.ProformaLinkRecordGetPayload<object>;
export type ProformaInvoiceConversionRow =
  Prisma.ProformaInvoiceConversionGetPayload<{ include: { shrinks: true } }>;

/** A `@db.Date` column holds the day at UTC midnight. */
export function toDateColumn(date: CalendarDate | null): Date | null {
  return date === null ? null : new Date(`${date.asString()}T00:00:00.000Z`);
}

export function fromDateColumn(value: Date | null): CalendarDate | null {
  return value === null
    ? null
    : CalendarDate.fromString(value.toISOString().slice(0, 10));
}

export function statusName(value: string): ProformaStatusName {
  const found = PROFORMA_STATUS_NAMES.find((name) => name === value);
  if (found === undefined) {
    throw new Error(`Not a pro-forma status: ${value}`);
  }
  return found;
}

/** One of `names`, or a thrown `Error` (a 500) for a value nothing writes. */
export function oneOf<T extends string>(
  names: readonly T[],
  value: string,
  what: string,
): T {
  const found = names.find((name) => name === value);
  if (found === undefined) {
    throw new Error(`Not ${what}: ${value}`);
  }
  return found;
}

function moveName(value: string): ProformaHistoryMove {
  return oneOf(PROFORMA_HISTORY_MOVES, value, 'a pro-forma history move');
}

export function methodsOf(values: readonly string[]): PaymentMethod[] {
  return values.map((value) =>
    oneOf(PAYMENT_METHODS, value, 'a payment method'),
  );
}

/** Every child row is expected in its order (`PROFORMA_RECORD_INCLUDE`). */
export function toState(row: ProformaStatusRecordRow): ProformaStatusState {
  return {
    reference: row.reference,
    status: statusName(row.status),
    approvalDate: fromDateColumn(row.approvalDate),
    statusBeforeClosing:
      row.statusBeforeClosing === null
        ? null
        : statusName(row.statusBeforeClosing),
    moves: row.moves.map((move) => toMove(move)),
    terms: termsOf(row.terms),
    deliveries: DeliverySchedule.of(
      row.deliveries.map((each) => toDelivery(each)),
    ),
    obligations: row.obligations.map((each) => toObligation(each)),
    conversions: row.conversions.map((each) => toConversion(each)),
    links: row.links.map((each) => toLink(each)),
  };
}

export function toLink(row: ProformaLinkRow): ProformaLinkView {
  return {
    id: row.id,
    kind: oneOf(LINK_KINDS, row.kind, 'a pro-forma link kind'),
    targetReference: row.targetReference,
    reason: row.reason,
    by: { userId: row.byUserId, name: row.byName },
    at: row.linkedAt,
    // A CHECK sets the removal's columns together.
    removal:
      row.removedAt === null
        ? null
        : {
            by: { userId: row.removedByUserId!, name: row.removedByName! },
            at: row.removedAt,
            reason: row.removalReason!,
            version: row.removedVersion!,
          },
  };
}

function toConversion(row: ProformaInvoiceConversionRow): InvoiceConversion {
  const undone =
    row.undoneByUserId !== null &&
    row.undoneByName !== null &&
    row.undoneAt !== null &&
    row.undoReason !== null &&
    row.undoneVersion !== null;
  if (
    !undone &&
    [
      row.undoneByUserId,
      row.undoneByName,
      row.undoneAt,
      row.undoReason,
      row.undoneVersion,
    ].some((value) => value !== null)
  ) {
    throw new Error(`Conversion ${row.id} is partly undone`);
  }
  return InvoiceConversion.fromPersistence({
    id: row.id,
    invoiceReference: row.invoiceReference,
    invoiceAmount: row.invoiceAmount,
    prepaymentShare: row.prepaymentShare,
    surplus: row.surplus,
    shrinks: row.shrinks.map((shrink) => ({
      forecastId: shrink.forecastId,
      shrink: shrink.shrink,
      returnedId: shrink.returnedId,
      deliveryDate: fromDateColumn(shrink.deliveryDate),
    })),
    reason: row.reason,
    by: { userId: row.byUserId, name: row.byName },
    at: row.convertedAt,
    undo: undone
      ? {
          by: { userId: row.undoneByUserId!, name: row.undoneByName! },
          at: row.undoneAt!,
          reason: row.undoReason!,
          version: row.undoneVersion!,
        }
      : null,
  });
}

/** `null` while no terms were ever saved; a save always holds at least one. */
export function termsOf(
  rows: readonly ProformaSettlementTermRow[],
): SettlementTerms | null {
  return rows.length === 0
    ? null
    : SettlementTerms.of(rows.map((each) => toTerm(each)));
}

export function toDelivery(row: {
  number: number;
  date: Date | null;
  note: string | null;
}): Delivery {
  return { number: row.number, date: fromDateColumn(row.date), note: row.note };
}

function toTerm(row: ProformaSettlementTermRow): SettlementTerm {
  return SettlementTerm.of({
    prepayment: row.prepayment,
    amount: amountOf(row),
    methods: methodsOf(row.methods),
    due: dueOf(row),
  });
}

/** A stored term's amount, a pro-forma's or an invoice's. */
export function amountOf(row: {
  readonly reference: string;
  readonly amountKind: string;
  readonly amount: bigint | null;
}): TermAmount {
  if (row.amountKind === 'remainder') return { kind: 'remainder' };
  if (row.amount === null) {
    throw new Error(
      `A ${row.amountKind} term without an amount: ${row.reference}`,
    );
  }
  if (row.amountKind === 'fixed') return { kind: 'fixed', rials: row.amount };
  if (row.amountKind === 'percentage') {
    return { kind: 'percentage', percent: Number(row.amount) };
  }
  throw new Error(`Not an amount kind: ${row.amountKind}`);
}

function dueOf(row: ProformaSettlementTermRow): TermDue {
  if (row.dueBasis === 'date') {
    const date = fromDateColumn(row.dueDate);
    if (date === null)
      throw new Error(`A date term without a date: ${row.reference}`);
    return { basis: 'date', date };
  }
  if (row.dueDays === null) {
    throw new Error(`A ${row.dueBasis} term without days: ${row.reference}`);
  }
  if (row.dueBasis === 'after-approval') {
    return { basis: 'after-approval', days: row.dueDays };
  }
  if (row.dueBasis === 'after-delivery' || row.dueBasis === 'after-invoice') {
    if (row.deliveryNumber === null) {
      throw new Error(
        `A ${row.dueBasis} term without a delivery: ${row.reference}`,
      );
    }
    return {
      basis: row.dueBasis,
      days: row.dueDays,
      deliveryNumber: row.deliveryNumber,
    };
  }
  throw new Error(`Not a due basis: ${row.dueBasis}`);
}

function toObligation(row: ProformaObligationRow): Obligation {
  const dueDate = fromDateColumn(row.dueDate);
  if (dueDate === null)
    throw new Error(`An obligation without a due date: ${row.reference}`);
  return Obligation.fromPersistence({
    id: row.id,
    termPosition: row.termPosition,
    termTitle: row.termTitle,
    kind: oneOf(OBLIGATION_KINDS, row.kind, 'an obligation kind'),
    amount: row.amount,
    dueDate,
    methods: methodsOf(row.methods),
    state: oneOf(OBLIGATION_STATES, row.state, 'an obligation state'),
    outReason:
      row.outReason === null
        ? null
        : oneOf(
            OBLIGATION_OUT_REASONS,
            row.outReason,
            'an obligation out reason',
          ),
    outAt: row.outAt,
    outVersion: row.outVersion,
    conversionId: row.conversionId,
    returnDecisionId: row.returnDecisionId,
  });
}

/** A term as its row stores it, at `position` in the user's order. */
export function termRow(
  reference: string,
  term: SettlementTerm,
  position: number,
) {
  const { amount, due } = term;
  return {
    reference,
    position,
    prepayment: term.prepayment,
    amountKind: amount.kind,
    amount: storedAmount(amount),
    methods: [...term.methods],
    dueBasis: due.basis,
    dueDate: due.basis === 'date' ? toDateColumn(due.date) : null,
    dueDays: due.basis === 'date' ? null : due.days,
    deliveryNumber: term.deliveryNumber(),
  };
}

/** Fixed Rials, the whole percentage, or `null` for the remainder. */
export function storedAmount(amount: TermAmount): bigint | null {
  if (amount.kind === 'fixed') return amount.rials;
  if (amount.kind === 'percentage') return BigInt(amount.percent);
  return null;
}

export function deliveryRow(reference: string, delivery: Delivery) {
  return {
    reference,
    number: delivery.number,
    date: toDateColumn(delivery.date),
    note: delivery.note,
  };
}

export function obligationRow(
  reference: string,
  obligation: Obligation,
  position: number,
) {
  return {
    id: obligation.id.asString(),
    reference,
    position,
    termPosition: obligation.termPosition,
    termTitle: obligation.termTitle,
    kind: obligation.kind,
    amount: obligation.amount,
    dueDate: toDateColumn(obligation.dueDate) as Date,
    methods: [...obligation.methods],
    conversionId: obligation.conversionId,
    returnDecisionId: obligation.returnDecisionId,
    ...obligationState(obligation),
  };
}

/** A conversion as its row stores it, at `position` in the order made. */
export function conversionRow(
  reference: string,
  conversion: InvoiceConversion,
  position: number,
) {
  return {
    id: conversion.id.asString(),
    reference,
    position,
    invoiceReference: conversion.invoiceReference,
    invoiceAmount: conversion.invoiceAmount,
    prepaymentShare: conversion.prepaymentShare,
    surplus: conversion.surplus,
    reason: conversion.reason,
    byUserId: conversion.by.userId,
    byName: conversion.by.name,
    convertedAt: conversion.at,
    ...conversionUndo(conversion),
  };
}

/** What an undo changes of a conversion's row — the only change a row ever sees. */
export function conversionUndo(conversion: InvoiceConversion) {
  const undo = conversion.undo;
  return {
    undoneByUserId: undo?.by.userId ?? null,
    undoneByName: undo?.by.name ?? null,
    undoneAt: undo?.at ?? null,
    undoReason: undo?.reason ?? null,
    undoneVersion: undo?.version ?? null,
  };
}

/** A link as its row stores it, at `position` in the order made. */
export function linkRow(
  reference: string,
  link: ProformaLinkView,
  position: number,
) {
  return {
    id: link.id,
    reference,
    position,
    kind: link.kind,
    targetReference: link.targetReference,
    reason: link.reason,
    byUserId: link.by.userId,
    byName: link.by.name,
    linkedAt: link.at,
    ...linkRemoval(link.removal),
  };
}

/** What a removal changes of a link's row — the only change a row ever sees. */
export function linkRemoval(removal: ProformaLinkRemoval | null) {
  return {
    removedByUserId: removal?.by.userId ?? null,
    removedByName: removal?.by.name ?? null,
    removedAt: removal?.at ?? null,
    removalReason: removal?.reason ?? null,
    removedVersion: removal?.version ?? null,
  };
}

export function shrinkRows(conversion: InvoiceConversion) {
  return conversion.shrinks.map((shrink, position) => ({
    conversionId: conversion.id.asString(),
    position,
    forecastId: shrink.forecastId,
    shrink: shrink.shrink,
    returnedId: shrink.returnedId,
    deliveryDate: toDateColumn(shrink.deliveryDate),
  }));
}

/** What taking an obligation out changes of its row — the only change a row ever sees. */
export function obligationState(obligation: Obligation) {
  return {
    state: obligation.state,
    outReason: obligation.outReason,
    outAt: obligation.outAt,
    outVersion: obligation.outVersion,
  };
}

function toMove(row: ProformaStatusMoveRow): ProformaMove {
  return {
    move: moveName(row.move),
    fromStatus: statusName(row.fromStatus),
    toStatus: statusName(row.toStatus),
    by: { userId: row.byUserId, name: row.byName },
    at: row.occurredAt,
    reason: row.reason,
    approvalDate: fromDateColumn(row.approvalDate),
    invoiceReference: row.invoiceReference,
    ...(row.returnDecisionId === null
      ? {}
      : { returnDecisionId: row.returnDecisionId }),
    ...(row.linkedReference === null
      ? {}
      : { linkedReference: row.linkedReference }),
  };
}
