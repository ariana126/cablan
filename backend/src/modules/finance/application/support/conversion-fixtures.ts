import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { DeliverySchedule } from '@finance/domain/value/delivery-schedule';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { SettlementTerm } from '@finance/domain/value/settlement-term';
import { SettlementTerms } from '@finance/domain/value/settlement-terms';

// Area 3's handler specs share the BRD's example (design §5.2) on the
// Gherkin's pro-forma 1405090801: 100,000,000, a 30,000,000 prepayment 3 days
// after approval, then 35,000,000 and the rest 30 and 60 days after the
// invoice of delivery 1 (1405/10/05); approved on 1405/09/12.

export const CONVERSION_PROFORMA: ProformaSummary = {
  reference: 'ref-1',
  number: '1405090801',
  date: CalendarDate.fromString('2026-11-29'),
  validUntil: CalendarDate.fromString('2026-12-11'),
  customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
  finalAmount: 100_000_000n,
  paymentTerms: { method: null, description: null },
};

export const BRD_TERMS = SettlementTerms.of([
  SettlementTerm.of({
    prepayment: true,
    amount: { kind: 'fixed', rials: 30_000_000n },
    methods: ['cash'],
    due: { basis: 'after-approval', days: 3 },
  }),
  SettlementTerm.of({
    prepayment: false,
    amount: { kind: 'fixed', rials: 35_000_000n },
    methods: ['cheque'],
    due: { basis: 'after-invoice', days: 30, deliveryNumber: 1 },
  }),
  SettlementTerm.of({
    prepayment: false,
    amount: { kind: 'remainder' },
    methods: ['cheque'],
    due: { basis: 'after-invoice', days: 60, deliveryNumber: 1 },
  }),
]);

/** Invoice `number` of `ref-1`, for `amount`, dated 1405/10/02 unless said. */
export function linkedInvoice(
  number: string,
  amount: bigint,
  date = '2026-12-23',
  proformaReference = 'ref-1',
): LinkedInvoice {
  return {
    reference: `inv-${number}`,
    number,
    date: CalendarDate.fromString(date),
    proformaReference,
    amountForProforma: amount,
    totalAmount: amount,
  };
}

/** `ref-1` approved with the BRD's terms: version 3, events released. */
export function approvedWithBrdTerms(at: Date): ProformaStatus {
  const context = {
    proforma: CONVERSION_PROFORMA,
    by: { userId: 'user-0', name: 'یاشار' },
    at,
    settled: SettledObligations.none(),
    invoicesWithDecidedReturns: new Set<string>(),
  };
  const record = ProformaStatus.untouched('ref-1');
  record.saveDeliveries(
    0,
    DeliverySchedule.of([
      { number: 1, date: CalendarDate.fromString('2026-12-26'), note: null },
    ]),
    null,
    context,
  );
  record.saveTerms(1, BRD_TERMS, null, context);
  record.approve('awaiting', CalendarDate.fromString('2026-12-03'), context);
  record.releaseEvents();
  return record;
}
