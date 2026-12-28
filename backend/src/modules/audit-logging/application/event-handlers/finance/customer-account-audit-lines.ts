import {
  AuditChange,
  AuditSubject,
} from '@audit-logging/application/service/audit-log.repository';
import {
  ObligationSnapshot,
  ReceiptSnapshot,
  SettledAmountSnapshot,
} from '@finance/domain/events/account-snapshots';
import { AllocationUndone } from '@finance/domain/events/allocation-undone.event';
import { ChequeAwaitingCollection } from '@finance/domain/events/cheque-awaiting-collection.event';
import { ChequeReturnedToUnpaid } from '@finance/domain/events/cheque-returned-to-unpaid.event';
import { CreditMoveUndone } from '@finance/domain/events/credit-move-undone.event';
import { CreditSpendUndone } from '@finance/domain/events/credit-spend-undone.event';
import { CreditSpent } from '@finance/domain/events/credit-spent.event';
import { CustomerAccountEvent } from '@finance/domain/events/customer-account-event';
import { MovedToCredit } from '@finance/domain/events/moved-to-credit.event';
import { OpeningCreditSet } from '@finance/domain/events/opening-credit-set.event';
import { OpeningObligationSnapshot } from '@finance/domain/events/opening-obligation-snapshot';
import { OpeningObligationUndone } from '@finance/domain/events/opening-obligation-undone.event';
import { OpeningObligationsRecorded } from '@finance/domain/events/opening-obligations-recorded.event';
import { ProformaMoneyFreed } from '@finance/domain/events/proforma-money-freed.event';
import { ReceiptAllocated } from '@finance/domain/events/receipt-allocated.event';
import { ReceiptAllocatedToSales } from '@finance/domain/events/receipt-allocated-to-sales.event';
import { ReceiptSetAside } from '@finance/domain/events/receipt-set-aside.event';
import { ReleaseUndone } from '@finance/domain/events/release-undone.event';
import { ReturnDecided } from '@finance/domain/events/return-decided.event';
import { ReturnDecisionUndone } from '@finance/domain/events/return-decision-undone.event';
import { ReturnSnapshot } from '@finance/domain/events/return-snapshot';

import { jalaliDayOf, proformaText } from './proforma-audit-lines';

const LINE_SEPARATOR = '؛ ';
const PART_SEPARATOR = '، ';

/*
 * A customer account's lines (finance area 4, design §5.5), values as they
 * stood at the write: `receipt` («دریافت سند 520 (واریز به ملی 6007)»),
 * `allocations` («پیش‌پرداخت پیش‌فاکتور 1405090801: 13,000,000؛ …», a credit
 * spend's rows too), `obligation`, `amount`, `openingCredit` (old → new) and
 * `reason` (only when given). A return's (area 7): `salesReturn` («مرجوعی 7811
 * فاکتور 10347»), then what it did — `obligations` (as `allocations`),
 * `credit`, `forecast` («20,000,000، 1405/12/19»). A pro-forma ended or reopened (area 7b):
 * `proforma` (its number), `credit`, `released`. Opening obligations:
 * `openingObligations` («4,000,000، 1405/10/15؛ …»), an undone one
 * `openingObligation`. Amounts grouped with «,», digits Latin.
 */

/** «<name> (<detailCode>)», or the code alone when the sales data gave no name. */
export function customerAccountSubject(
  event: CustomerAccountEvent,
): AuditSubject {
  return {
    field: 'customerAccount',
    value:
      event.customerName === null
        ? event.detailCode
        : `${event.customerName} (${event.detailCode})`,
  };
}

export function receiptAllocatedChanges(
  event: ReceiptAllocated,
): AuditChange[] {
  return [
    receiptLine(event.receipt),
    added('allocations', amountsLine(event.allocations)),
  ];
}

export function allocationUndoneChanges(
  event: AllocationUndone,
): AuditChange[] {
  return [
    receiptLine(event.receipt),
    added('obligation', obligationText(event.obligation)),
    added('amount', rials(event.amount)),
    ...reasonLine(event),
  ];
}

export function movedToCreditChanges(event: MovedToCredit): AuditChange[] {
  return [receiptLine(event.receipt), added('amount', rials(event.amount))];
}

export function creditMoveUndoneChanges(
  event: CreditMoveUndone,
): AuditChange[] {
  return [
    receiptLine(event.receipt),
    added('amount', rials(event.amount)),
    ...reasonLine(event),
  ];
}

export function creditSpentChanges(event: CreditSpent): AuditChange[] {
  return [added('allocations', amountsLine(event.spends))];
}

export function creditSpendUndoneChanges(
  event: CreditSpendUndone,
): AuditChange[] {
  return [
    added('obligation', obligationText(event.obligation)),
    added('amount', rials(event.amount)),
    ...reasonLine(event),
  ];
}

export function receiptSetAsideChanges(event: ReceiptSetAside): AuditChange[] {
  return [receiptLine(event.receipt), ...reasonLine(event)];
}

export function receiptAllocatedToSalesChanges(
  event: ReceiptAllocatedToSales,
): AuditChange[] {
  return [receiptLine(event.receipt), ...reasonLine(event)];
}

export function openingCreditSetChanges(
  event: OpeningCreditSet,
): AuditChange[] {
  return [
    {
      field: 'openingCredit',
      previousValue: rials(event.from),
      newValue: rials(event.to),
    },
    ...reasonLine(event),
  ];
}

/** Each row's amount and due date, then why. */
export function openingObligationsRecordedChanges(
  event: OpeningObligationsRecorded,
): AuditChange[] {
  return [
    added(
      'openingObligations',
      event.rows.map((row) => openingText(row)).join(LINE_SEPARATOR),
    ),
    ...reasonLine(event),
  ];
}

export function openingObligationUndoneChanges(
  event: OpeningObligationUndone,
): AuditChange[] {
  return [
    added('openingObligation', openingText(event.openingObligation)),
    ...reasonLine(event),
  ];
}

/** «4,000,000، 1405/10/15»: the amount, then the due date. */
function openingText({ amount, dueDate }: OpeningObligationSnapshot): string {
  return `${rials(amount)}${PART_SEPARATOR}${jalaliDayOf(dueDate)}`;
}

/** What the cheque had settled and, when it brought any, the credit moved back. */
export function chequeReturnedToUnpaidChanges(
  event: ChequeReturnedToUnpaid,
): AuditChange[] {
  return [
    receiptLine(event.receipt),
    ...(event.allocations.length === 0
      ? []
      : [added('allocations', amountsLine(event.allocations))]),
    ...(event.creditMovedBack === null
      ? []
      : [added('amount', rials(event.creditMovedBack))]),
    ...reasonLine(event),
  ];
}

export function chequeAwaitingCollectionChanges(
  event: ChequeAwaitingCollection,
): AuditChange[] {
  return [receiptLine(event.receipt), ...reasonLine(event)];
}

/** What the return took off which obligations, the credit it gave and what went back to forecast, each only when it did. */
export function returnDecidedChanges(event: ReturnDecided): AuditChange[] {
  const { reductions, credit, forecast } = event;
  return [
    returnLine(event.salesReturn),
    ...(reductions.length === 0
      ? []
      : [added('obligations', amountsLine(reductions))]),
    ...(credit === null ? [] : [added('credit', rials(credit))]),
    ...(forecast === null
      ? []
      : [
          added(
            'forecast',
            `${rials(forecast.amount)}${PART_SEPARATOR}${jalaliDayOf(forecast.date)}`,
          ),
        ]),
  ];
}

export function returnDecisionUndoneChanges(
  event: ReturnDecisionUndone,
): AuditChange[] {
  return [returnLine(event.salesReturn), ...reasonLine(event)];
}

/** (Area 7b) what voiding or closing the pro-forma gave as credit and released, each only when it did. */
export function proformaMoneyFreedChanges(
  event: ProformaMoneyFreed,
): AuditChange[] {
  const { proforma, credit, released } = event;
  return [
    added('proforma', proformaText(proforma)),
    ...(credit === null ? [] : [added('credit', rials(credit))]),
    ...(released === null ? [] : [added('released', rials(released))]),
    ...reasonLine(event),
  ];
}

export function releaseUndoneChanges(event: ReleaseUndone): AuditChange[] {
  return [
    added('proforma', proformaText(event.proforma)),
    added('released', rials(event.released)),
    ...reasonLine(event),
  ];
}

/** The return and its invoice, each by its reference when the sales data no longer gives its number. */
function returnLine(salesReturn: ReturnSnapshot): AuditChange {
  const { number, reference, invoiceNumber, invoiceReference } = salesReturn;
  return added(
    'salesReturn',
    `مرجوعی ${number ?? reference} فاکتور ${invoiceNumber ?? invoiceReference}`,
  );
}

function added(field: string, newValue: string): AuditChange {
  return { field, previousValue: '', newValue };
}

/** The receipt label, then its description in parentheses when it has one. */
function receiptLine(receipt: ReceiptSnapshot): AuditChange {
  return added(
    'receipt',
    receipt.description === null
      ? receipt.label
      : `${receipt.label} (${receipt.description})`,
  );
}

function reasonLine(event: CustomerAccountEvent): AuditChange[] {
  return event.reason === null ? [] : [added('reason', event.reason)];
}

/**
 * «<title> پیش‌فاکتور <number>» — the title alone when the sales data no
 * longer holds the pro-forma, for an invoice's own obligation (area 3b),
 * whose title names its invoice already: «قسط 1 فاکتور 10800», and for an
 * opening obligation, which no document stands behind.
 */
function obligationText(obligation: ObligationSnapshot): string {
  const { source, title, documentNumber } = obligation;
  switch (source.document) {
    case 'proforma': {
      return documentNumber === null
        ? title
        : `${title} پیش‌فاکتور ${documentNumber}`;
    }
    case 'invoice':
    case 'opening': {
      return title;
    }
  }
}

function amountsLine(rows: readonly SettledAmountSnapshot[]): string {
  return rows
    .map((row) => `${obligationText(row)}: ${rials(row.amount)}`)
    .join(LINE_SEPARATOR);
}

/** Decimal Rial text grouped by thousands: «13,000,000». */
function rials(amount: string): string {
  return BigInt(amount).toLocaleString('en-US');
}
