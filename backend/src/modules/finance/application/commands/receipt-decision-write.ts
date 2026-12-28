import {
  customerLockKey,
  exclusively,
} from '@finance/application/service/customer-lock';
import {
  AccountWriteContext,
  CustomerAccount,
} from '@finance/domain/customer-account.aggregate';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { FinanceStartDates } from '@finance/domain/service/finance-start-dates.port';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { Receipt } from '@finance/domain/value/receipt';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider, Identity } from '@framework/domain';

/** What a decision on a receipt reads. */
export interface ReceiptDecisionSources {
  readonly salesDocuments: SalesDocuments;
  readonly startDates: FinanceStartDates;
  readonly accounts: CustomerAccountRepository;
  readonly displayNames: DisplayNameProvider;
  readonly clock: Clock;
  readonly unitOfWork: UnitOfWork;
}

/** A decision on a receipt as the user sent it. */
export interface ReceiptDecisionRequest {
  readonly detailCode: string;
  /** The account's version the user saw: 0 while it has no record. */
  readonly expectedVersion: number;
  readonly receiptReference: string;
  /** `null` when none was given: the account says whether one is needed. */
  readonly reason: string | null;
  readonly actorId: Identity;
}

/**
 * Runs a decision on a receipt (receipt triage). The customer's receipts are
 * read before the lock; then, holding the customer's lock as every write that
 * settles does, the account is loaded, decided on and saved, a lost race
 * being `CustomerAccountChanged`. An account nobody has written yet is opened
 * here, whatever the sales data knows of the customer: with no receipt of
 * theirs the account refuses as `ReceiptNotFound`, and nothing is saved.
 */
export async function writeReceiptDecision(
  sources: ReceiptDecisionSources,
  request: ReceiptDecisionRequest,
  decide: (
    account: CustomerAccount,
    receipt: Receipt | null,
    context: AccountWriteContext,
  ) => void,
): Promise<void> {
  const { detailCode, receiptReference, actorId } = request;
  const start = sources.startDates.current();
  const receipts = await sources.salesDocuments.receiptsOfCustomer(
    detailCode,
    start,
  );
  const receipt =
    receipts.find(
      ({ reference, date }) =>
        reference === receiptReference && start.includes(date),
    ) ?? null;
  await exclusively(
    sources.unitOfWork,
    [customerLockKey(detailCode)],
    async () => {
      const account =
        (await sources.accounts.find(detailCode)) ??
        CustomerAccount.opened(detailCode);
      decide(account, receipt, {
        by: {
          userId: actorId.asString(),
          name: await sources.displayNames.getName(actorId),
        },
        at: sources.clock.now(),
        customerName: receipt?.customer.name ?? null,
      });
      await sources.accounts.save(account);
    },
  );
}
