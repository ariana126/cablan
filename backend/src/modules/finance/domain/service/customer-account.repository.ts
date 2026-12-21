import { CustomerAccount } from '../customer-account.aggregate';

/**
 * Where customer accounts are kept (finance's own tables, area 4). An
 * account holds receipt references, never what the sales data says of them
 * (D4).
 */
export abstract class CustomerAccountRepository {
  /** The account of the customer with this detail code; `null` while nobody has acted on it. */
  abstract find(detailCode: string): Promise<CustomerAccount | null>;

  /**
   * Writes the account as its writes since load leave it, and dispatches its
   * events, in one transaction (ADR 0007). Refuses a lost update — the
   * account was created or written by someone else since it was loaded —
   * as `CustomerAccountChanged`, writing nothing.
   */
  abstract save(account: CustomerAccount): Promise<void>;
}
