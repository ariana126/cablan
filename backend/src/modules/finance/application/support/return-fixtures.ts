import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { InvoiceAgreement } from '@finance/domain/invoice-agreement.aggregate';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import {
  ReturnDecisionRequest,
  ReturnDecisionView,
} from '@finance/domain/value/return-decision';
import { ReturnPart } from '@finance/domain/value/return-part';
import {
  ActiveSettlement,
  SettledObligations,
} from '@finance/domain/value/settled-obligations';

import {
  CUSTOMER_CODE,
  CUSTOMER_NAME,
  PROFORMA_SOURCE,
} from './account-fixtures';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from './conversion-fixtures';
import {
  INVOICE_10800,
  INVOICE_10800_SOURCE,
  INVOICE_CUSTOMER,
} from './invoice-fixtures';

// Area 7's specs share design §5.3's example on area 3's pro-forma
// 1405090801: its invoice 10347 of 20,000,000 took a prepayment share of
// 6,000,000 and made two firm instalments of 7,000,000 (due 2027-01-22 and
// 2027-02-21), and return 7811 takes all of it back.

const START = FinanceStartDate.fromString('2026-10-23');
const BY = { userId: 'user-0', name: 'یاشار' };

export const INVOICE_10347 = linkedInvoice('10347', 20_000_000n);

export const RETURN_7811: ReturnPart = {
  reference: 'ret-7811',
  number: '7811',
  date: CalendarDate.fromString('2026-12-30'),
  customer: { detailCode: CUSTOMER_CODE, name: CUSTOMER_NAME },
  invoice: {
    reference: 'inv-10347',
    number: '10347',
    date: INVOICE_10347.date,
  },
  proforma: { reference: 'ref-1', number: '1405090801' },
  amount: 20_000_000n,
};

/** Return 7790 of invoice 10800's own part, 5,000,000 of its 50,000,000. */
export const RETURN_7790: ReturnPart = {
  reference: 'ret-7790',
  number: '7790',
  date: CalendarDate.fromString('2026-12-29'),
  customer: INVOICE_10800.customer,
  invoice: {
    reference: INVOICE_10800.reference,
    number: INVOICE_10800.number,
    date: INVOICE_10800.date,
  },
  proforma: null,
  amount: 5_000_000n,
};

/** `ref-1` approved with the BRD's terms and invoice 10347 converted as proposed: version 4, events released. */
export function convertedProforma(at: Date): ProformaStatus {
  const record = approvedWithBrdTerms(at);
  const proposal = record.proposeConversion(INVOICE_10347, CONVERSION_PROFORMA);
  record.convertInvoice(
    3,
    INVOICE_10347,
    INVOICE_10347.amountForProforma,
    {
      firm: proposal.firm,
      shrinks: proposal.shrinks.map((row) => ({
        obligationId: row.obligationId,
        shrink: row.shrink,
        remainderDueDate: row.remainderDueDate,
      })),
    },
    null,
    {
      proforma: CONVERSION_PROFORMA,
      by: BY,
      at,
      settled: SettledObligations.none(),
      invoicesWithDecidedReturns: null,
    },
  );
  record.releaseEvents();
  return record;
}

/** The active obligations invoice 10347 made on the pro-forma, in term order. */
export function instalmentsOf(record: ProformaStatus) {
  return record
    .obligations()
    .filter(
      (each) => each.isActive() && record.invoiceOf(each) === 'inv-10347',
    );
}

/** Rows taking `amounts` off `obligations`, in turn. */
export function rowsOn(
  obligations: readonly { readonly id: { asString(): string } }[],
  ...amounts: readonly bigint[]
): ReturnDecisionRequest['rows'] {
  return amounts.map((amount, index) => ({
    obligationId: obligations[index].id.asString(),
    amount,
  }));
}

/** Return 7811 decided as proposed — 14,000,000 off the instalments, 6,000,000 to credit — with `forecast` back on the pro-forma, when given. */
export function decidingAll(
  record: ProformaStatus,
  forecast: ReturnDecisionRequest['forecast'] = null,
): ReturnDecisionRequest {
  return {
    partReference: RETURN_7811.reference,
    expectedAmount: RETURN_7811.amount,
    rows: rowsOn(instalmentsOf(record), 7_000_000n, 7_000_000n),
    forecast,
  };
}

/**
 * `account` with `part` of `document`'s invoice decided by `request`, events
 * released, as an earlier write left it; what it puts back into forecast is
 * the caller's to put on the pro-forma. `settled` is what any account had
 * settled of the document.
 */
export function decide(
  account: CustomerAccount,
  part: ReturnPart,
  document: ProformaStatus | InvoiceAgreement,
  request: ReturnDecisionRequest,
  at: Date,
  settled: readonly ActiveSettlement[] = [],
): ReturnDecisionView {
  const onProforma = document instanceof ProformaStatus;
  const obligations = onProforma
    ? instalmentsOf(document)
    : document.obligations().filter((each) => each.isActive());
  const decision = account.decideReturn(
    account.version(),
    request,
    {
      part,
      start: START,
      document: {
        source: onProforma
          ? PROFORMA_SOURCE
          : { document: 'invoice', reference: part.invoice!.reference },
        documentNumber: onProforma ? '1405090801' : '10800',
        customerDetailCode: account.detailCode(),
        obligations: obligations.map((each) => ({
          obligationId: each.id.asString(),
          title: each.termTitle,
          amount: each.amount,
        })),
        settled: SettledObligations.underLock(settled),
        bounceOf: () => null,
      },
      proforma: onProforma
        ? { approved: true, version: document.version() }
        : null,
    },
    { by: BY, at, customerName: part.customer?.name ?? null },
  );
  account.releaseEvents();
  return decision;
}

/**
 * The account of invoice 10800's customer with return 7790 decided while the
 * invoice was wholly paid — all of it credit — and the payment undone since:
 * the invoice owes again, and nothing is settled of it. `part` for a return
 * of another invoice's own part.
 */
export function accountWithCreditOnlyReturn(
  agreement: InvoiceAgreement,
  at: Date,
  part: ReturnPart = RETURN_7790,
): CustomerAccount {
  const account = CustomerAccount.opened(INVOICE_CUSTOMER.detailCode);
  decide(
    account,
    part,
    agreement,
    {
      partReference: part.reference,
      expectedAmount: part.amount,
      rows: [],
      forecast: null,
    },
    at,
    agreement.obligations().map((obligation, index) => ({
      id: `paid-${index}`,
      kind: 'allocation',
      accountDetailCode: INVOICE_CUSTOMER.detailCode,
      source: INVOICE_10800_SOURCE,
      obligationId: obligation.id.asString(),
      amount: obligation.amount,
      receiptReference: 'rcp-520-1',
      awaitedBounces: [],
      returnDecisionId: null,
      at,
    })),
  );
  return account;
}

/** An account that decided a return of the part of invoice 10800 that pro-forma `ref-1` stands behind; the rest of the invoice is its own. */
export function accountWithReturnOnProformaPartOf10800(
  at: Date,
): CustomerAccount {
  const account = CustomerAccount.opened(CUSTOMER_CODE);
  const record = convertedProforma(at);
  const part = { ...RETURN_7811, invoice: RETURN_7790.invoice };
  decide(account, part, record, decidingAll(record), at);
  return account;
}
