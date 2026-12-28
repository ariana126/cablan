import { CustomerAccount } from '@finance/domain/customer-account.aggregate';

/**
 * The read side of the customer accounts (area 4): every account in one
 * read, for the customer list's totals and flags — never one per customer —
 * and one account by the customer's detail code, for its page.
 */
export abstract class CustomerAccountReader {
  /** Without their history: `entries()` is empty. */
  abstract all(): Promise<CustomerAccount[]>;
  /** `null` while nobody has acted on the customer's account. */
  abstract find(detailCode: string): Promise<CustomerAccount | null>;
}
