import { AuditChange } from '@audit-logging/application/service/audit-log.repository';
import { ProformaSettlementSaved } from '@finance/domain/events/proforma-settlement-saved.event';
import {
  DeliverySnapshot,
  PaymentMethod,
  SettlementTermSnapshot,
} from '@finance/domain/events/settlement-snapshots';

import { jalaliDayOf } from './proforma-audit-lines';

/** The payment methods in the reader's words (the contract's labels). */
const PAYMENT_METHOD_LABELS: Readonly<Record<PaymentMethod, string>> = {
  cash: 'نقد/واریز',
  cheque: 'چک',
  credit: 'اعتبار حساب مشتری',
  goods: 'تسویه کالایی',
};

const LINE_SEPARATOR = '؛ ';
const PART_SEPARATOR = '، ';

/**
 * A terms save's lines, a pro-forma's or (area 3b) an invoice's: `settlementTerms` (before → after, one term after
 * another, `''` for none), then `reason` when one was given.
 */
export function termsChanges(event: {
  readonly before: readonly SettlementTermSnapshot[] | null;
  readonly after: readonly SettlementTermSnapshot[] | null;
  readonly reason: string | null;
}): AuditChange[] {
  return withReason(event, {
    field: 'settlementTerms',
    previousValue: termsLine(event.before ?? []),
    newValue: termsLine(event.after ?? []),
  });
}

/**
 * A deliveries save's lines: `deliveries` (before → after, one delivery
 * after another, `''` for none), then `reason` when one was given.
 */
export function deliveriesChanges(
  event: ProformaSettlementSaved<readonly DeliverySnapshot[]>,
): AuditChange[] {
  return withReason(event, {
    field: 'deliveries',
    previousValue: deliveriesLine(event.before),
    newValue: deliveriesLine(event.after),
  });
}

function withReason(
  event: { readonly reason: string | null },
  change: AuditChange,
): AuditChange[] {
  return event.reason === null
    ? [change]
    : [change, { field: 'reason', previousValue: '', newValue: event.reason }];
}

/** «<title>: <amount>، <methods>، <due>» per term, joined by «؛ ». */
function termsLine(terms: readonly SettlementTermSnapshot[]): string {
  return terms
    .map((term) =>
      [
        `${term.title}: ${amountOf(term)}`,
        ...term.methods.map((method) => PAYMENT_METHOD_LABELS[method]),
        dueOf(term),
      ].join(PART_SEPARATOR),
    )
    .join(LINE_SEPARATOR);
}

function amountOf(term: SettlementTermSnapshot): string {
  if (term.amountKind === 'remainder') return 'الباقی';
  if (term.amountKind === 'percentage') return `${term.amount} درصد`;
  return `${BigInt(term.amount ?? '0').toLocaleString('en-US')} ریال`;
}

function dueOf(term: SettlementTermSnapshot): string {
  switch (term.dueBasis) {
    case 'date': {
      return jalaliDayOf(term.dueDate ?? '');
    }
    case 'after-approval': {
      return `${term.dueDays} روز پس از تأیید`;
    }
    case 'after-delivery': {
      return `${term.dueDays} روز پس از تحویل ${term.deliveryNumber}`;
    }
    case 'after-invoice': {
      // An invoice's own terms follow the invoice itself: no delivery.
      return term.deliveryNumber === null
        ? `${term.dueDays} روز پس از فاکتور`
        : `${term.dueDays} روز پس از فاکتور تحویل ${term.deliveryNumber}`;
    }
  }
}

/** «تحویل <n>: <Jalali date | نامشخص>( (<note>))» per delivery, joined by «؛ ». */
function deliveriesLine(deliveries: readonly DeliverySnapshot[]): string {
  return deliveries
    .map((delivery) => {
      const date =
        delivery.date === null ? 'نامشخص' : jalaliDayOf(delivery.date);
      const note = delivery.note === null ? '' : ` (${delivery.note})`;
      return `تحویل ${delivery.number}: ${date}${note}`;
    })
    .join(LINE_SEPARATOR);
}
