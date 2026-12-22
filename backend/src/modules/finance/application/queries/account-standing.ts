import { ProformaObligationRow } from '@finance/application/service/proforma-obligation.reader';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { stillOwed } from '@finance/domain/value/account-amounts';
import {
  accountFlags,
  BouncedChequeFlag,
  bouncedChequeFlag,
  customerMismatch,
  receiptFlags,
} from '@finance/domain/value/account-flags';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { bounceOf, Receipt } from '@finance/domain/value/receipt';
import {
  ActiveSettlement,
  SettledObligations,
} from '@finance/domain/value/settled-obligations';

import { CustomerAccountListItem } from './customer-account.read-model';

/**
 * What a customer's standing is read from (area 4, design §5.2, §5.6): the
 * sales data now — its receipts and the pro-formas from the start date on —
 * its account (or an opened one), the obligations of the pro-formas
 * concerned, and every account's active settlements on them.
 */
export interface StandingSources {
  readonly proformas: readonly ProformaSummary[];
  /** The customer's receipts in the sales data now, from the start date on. */
  readonly receipts: readonly Receipt[];
  readonly account: CustomerAccount;
  readonly obligations: readonly ProformaObligationRow[];
  /** Every account's active settlements on those obligations. */
  readonly settlements: readonly ActiveSettlement[];
}

/** The customer of a pro-forma now (`null`: no detail code, or not in the sales data from the start date on). */
export function customerNow(
  proformas: readonly ProformaSummary[],
  proformaReference: string,
): string | null {
  return (
    proformas.find((proforma) => proforma.reference === proformaReference)
      ?.customer?.detailCode ?? null
  );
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
 * receipts' unallocated amounts, its credit balance, what its pro-formas'
 * active firm obligations still owe (every account's settlements counted),
 * the four flags of design §5.6 and area 5's of its bounced cheques.
 * What a bounced cheque has left is not unallocated money.
 */
export function standingOf(
  sources: StandingSources,
  name: string | null,
): CustomerAccountListItem {
  const { account, receipts, proformas, obligations, settlements } = sources;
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
        customerNow(proformas, row.proformaReference) === code,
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
      customerMismatch: customerMismatch(code, settlements, (reference) =>
        customerNow(proformas, reference),
      ),
      bouncedCheques: receipts.flatMap((receipt) => {
        const flag = bouncedChequeFlagOf(account, receipt);
        return flag === null ? [] : [flag];
      }),
    }),
  };
}

/** The customer's name as the sales data gives it now: from its receipts, else its pro-formas; `null` when neither names it. */
export function customerNameOf(
  detailCode: string,
  receipts: readonly Receipt[],
  proformas: readonly ProformaSummary[],
): string | null {
  return (
    receipts.find((receipt) => receipt.customer.detailCode === detailCode)
      ?.customer.name ??
    proformas.find((proforma) => proforma.customer?.detailCode === detailCode)
      ?.customer?.name ??
    null
  );
}
