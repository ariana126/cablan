import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { AccountActor } from '@finance/domain/value/account-settlement';
import { Receipt } from '@finance/domain/value/receipt';

/**
 * Allocates `receipt` to sales on its customer's account, as the treasurer
 * does before anyone in sales can use it: one more version. Call it as an
 * actor, or it leaves no audit entry.
 */
export async function allocateToSales(
  accounts: CustomerAccountRepository,
  receipt: Receipt,
  by: AccountActor,
  at: Date,
): Promise<void> {
  const customer = receipt.customer;
  const account =
    (await accounts.find(customer.detailCode)) ??
    CustomerAccount.opened(customer.detailCode);
  account.allocateToSales(account.version(), receipt.reference, receipt, null, {
    by,
    at,
    customerName: customer.name,
  });
  await accounts.save(account);
}
