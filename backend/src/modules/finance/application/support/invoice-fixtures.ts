import { InvoiceAgreement } from '@finance/domain/invoice-agreement.aggregate';
import { ObligationSource } from '@finance/domain/value/account-amounts';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { InvoiceTerms } from '@finance/domain/value/invoice-terms';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';

// Area 3b's specs share the Gherkin's invoice 10800 of «پناهنده» (02/5/700):
// 50,000,000, dated 1405/10/03, no pro-forma behind any of it.

export const INVOICE_CUSTOMER = { detailCode: '02/5/700', name: 'پناهنده' };
export const INVOICE_10800: UnlinkedInvoice = {
  reference: 'inv-10800',
  number: '10800',
  date: CalendarDate.fromString('2026-12-24'),
  customer: INVOICE_CUSTOMER,
  amount: 50_000_000n,
  totalAmount: 50_000_000n,
};
export const INVOICE_10800_SOURCE: ObligationSource = {
  document: 'invoice',
  reference: 'inv-10800',
};

/** The whole amount on the invoice's day. */
export const WHOLE_ON_INVOICE_DAY = InvoiceTerms.of([
  {
    amount: { kind: 'remainder' },
    methods: ['cash'],
    due: { basis: 'after-invoice', days: 0 },
  },
]);

/** 40% on the invoice's day, the rest 60 days later: 20,000,000 and 30,000,000 of invoice 10800. */
export const TWO_INSTALMENTS = InvoiceTerms.of([
  {
    amount: { kind: 'percentage', percent: 40 },
    methods: ['cash'],
    due: { basis: 'after-invoice', days: 0 },
  },
  {
    amount: { kind: 'remainder' },
    methods: ['cheque'],
    due: { basis: 'after-invoice', days: 60 },
  },
]);

export const TERMS_ENTERED_AT = new Date('2026-12-25T06:30:00.000Z');

/** `invoice` with `terms` in force (version 1), events released. */
export function invoiceWithTerms(
  invoice: UnlinkedInvoice = INVOICE_10800,
  terms: InvoiceTerms = TWO_INSTALMENTS,
): InvoiceAgreement {
  const agreement = InvoiceAgreement.untouched(invoice.reference);
  agreement.saveTerms(
    { version: 0, amount: invoice.amount },
    terms,
    null,
    0n,
    writingOn(invoice),
  );
  agreement.releaseEvents();
  return agreement;
}

/** The same agreement once its terms were removed (version 2), events released. */
export function invoiceWithTermsRemoved(
  invoice: UnlinkedInvoice = INVOICE_10800,
): InvoiceAgreement {
  const agreement = invoiceWithTerms(invoice);
  agreement.removeTerms(1, 'اشتباه ثبت شد', writingOn(invoice));
  agreement.releaseEvents();
  return agreement;
}

function writingOn(invoice: UnlinkedInvoice) {
  return {
    invoice,
    by: { userId: 'user-0', name: 'یاشار' },
    at: TERMS_ENTERED_AT,
    settled: SettledObligations.none(),
    returnDecided: false,
  };
}
