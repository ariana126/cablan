import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { stillOwed } from '@finance/domain/value/account-amounts';
import {
  accountFlags,
  BouncedChequeFlag,
  bouncedChequeFlag,
  customerMismatch,
  receiptFlags,
} from '@finance/domain/value/account-flags';
import { ProformaCustomer } from '@finance/domain/value/proforma-summary';
import { bounceOf, Receipt } from '@finance/domain/value/receipt';
import { ReturnFlag } from '@finance/domain/value/return-flags';
import {
  ActiveSettlement,
  SettledObligations,
} from '@finance/domain/value/settled-obligations';

import { AccountDocuments, AccountObligationRow } from './account-obligations';
import { CustomerAccountListItem } from './customer-account.read-model';

/**
 * What a customer's standing is read from (area 4, design §5.2, §5.6): the
 * sales data now — its receipts, and the pro-formas and invoices with terms
 * from the start date on — its account (or an opened one), the obligations
 * of the documents concerned, and every account's active settlements on
 * them.
 */
export interface StandingSources {
  readonly documents: AccountDocuments;
  /** The customer's receipts allocated to sales, in the sales data now, from the start date on (`receiptsToSales`). */
  readonly receipts: readonly Receipt[];
  readonly account: CustomerAccount;
  readonly obligations: readonly AccountObligationRow[];
  /** Every account's active settlements on those obligations. */
  readonly settlements: readonly ActiveSettlement[];
  /** (Area 7) what its sales returns raise. */
  readonly returns: readonly ReturnFlag[];
}

/** The flag of a receipt the sales data holds as the account's customer's, should it be a bounced cheque (area 5, design §5.3). */
export function bouncedChequeFlagOf(
  account: CustomerAccount,
  receipt: Receipt,
): BouncedChequeFlag | null {
  const { allocated, toCredit } = account.receiptAmounts(
    receipt.reference,
    receipt.amount,
    true,
  );
  return bouncedChequeFlag(
    bounceOf(receipt),
    allocated + toCredit,
    account.awaitedBounces(receipt.reference),
  );
}

/**
 * A customer's totals and flags as the list and the page show them: its
 * receipts' unallocated amounts, its credit balance, what its documents'
 * active firm obligations still owe (every account's settlements counted),
 * the four flags of design §5.6, area 5's of its bounced cheques and area
 * 7's of its sales returns.
 * What a bounced cheque has left is not unallocated money.
 */
export function standingOf(
  sources: StandingSources,
  name: string | null,
): CustomerAccountListItem {
  const { account, receipts, documents, obligations, settlements } = sources;
  const code = account.detailCode();
  const amountsOf = (receipt: Receipt) =>
    account.receiptAmounts(
      receipt.reference,
      receipt.amount,
      bounceOf(receipt) !== null,
    );
  const firmOutstanding = obligations
    .filter(
      (row) =>
        row.active &&
        row.kind === 'firm' &&
        documents.customerOf(row.source) === code,
    )
    .reduce(
      (total, row) =>
        total +
        stillOwed(
          row.amount,
          SettledObligations.of(settlements).settledOn(row.obligationId),
        ),
      0n,
    );
  const used = new Set(
    account
      .activeSettlements()
      .flatMap((settlement) =>
        settlement.receiptReference === null
          ? []
          : [settlement.receiptReference],
      ),
  );
  const receiptMismatch = [...used].some((reference) => {
    const held =
      receipts.find((receipt) => receipt.reference === reference) ?? null;
    return receiptFlags(
      held,
      account.receiptAmounts(
        reference,
        held?.amount ?? null,
        bounceOf(held) !== null,
      ),
      null,
    ).includes('receipt-mismatch');
  });
  return {
    detailCode: code,
    name,
    unallocated: receipts.reduce(
      (total, receipt) => total + amountsOf(receipt).unallocated,
      0n,
    ),
    creditBalance: account.creditBalance(),
    firmOutstanding,
    flags: accountFlags({
      unallocatedReceipt: receipts.some(
        (receipt) => amountsOf(receipt).unallocated > 0n,
      ),
      chequeMismatch: receipts.some((receipt) => receipt.chequeMismatch),
      receiptMismatch,
      customerMismatch: customerMismatch(code, settlements, (source) =>
        documents.customerOf(source),
      ),
      bouncedCheques: receipts.flatMap((receipt) => {
        const flag = bouncedChequeFlagOf(account, receipt);
        return flag === null ? [] : [flag];
      }),
      returns: sources.returns,
    }),
  };
}

/** The customer's name as the sales data gives it now: from its receipts, else its pro-formas, else (area 3b) its invoices with terms, else (area 7) its returns; `null` when none names it. */
export function customerNameOf(
  detailCode: string,
  receipts: readonly Receipt[],
  documents: readonly { readonly customer: ProformaCustomer | null }[],
): string | null {
  return (
    receipts.find((receipt) => receipt.customer.detailCode === detailCode)
      ?.customer.name ??
    documents.find((document) => document.customer?.detailCode === detailCode)
      ?.customer?.name ??
    null
  );
}
