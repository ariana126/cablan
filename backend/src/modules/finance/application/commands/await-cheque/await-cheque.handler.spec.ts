import { customerLockKey } from '@finance/application/service/customer-lock';
import {
  accountSettling,
  bounced,
  cheque,
  CUSTOMER_CODE,
  prepaymentOf,
  PROFORMA_SOURCE,
} from '@finance/application/support/account-fixtures';
import {
  ACCOUNT_NOW,
  accountHandler,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import { approvedWithBrdTerms } from '@finance/application/support/conversion-fixtures';
import { ChequeAwaitingCollection } from '@finance/domain/events/cheque-awaiting-collection.event';
import { ChequeAlreadyAwaiting } from '@finance/domain/exceptions/cheque-already-awaiting.exception';

import { AwaitChequeCommand } from './await-cheque.command';
import { AwaitChequeHandler } from './await-cheque.handler';

const RECEIVED = cheque('530', '594227', 8_000_000n);

/** The customer's cheque 594227 of 8,000,000, 5,000,000 of it allocated to the prepayment before it bounced (version 1). */
async function makeSut() {
  const fakes = accountWriteSources();
  fakes.salesDocuments.receives(bounced(RECEIVED));
  const record = approvedWithBrdTerms(new Date('2026-12-03T06:30:00.000Z'));
  await fakes.statuses.save(record);
  fakes.accounts.holds(
    accountSettling(
      prepaymentOf(record),
      5_000_000n,
      ACCOUNT_NOW,
      CUSTOMER_CODE,
      PROFORMA_SOURCE,
      RECEIVED,
    ),
  );
  return { sut: accountHandler(AwaitChequeHandler, fakes), ...fakes };
}

function awaited(version = 1) {
  return new AwaitChequeCommand(
    CUSTOMER_CODE,
    version,
    'chq-530-594227',
    'دوباره واگذار می‌شود',
    KARIMI,
  );
}

describe('AwaitChequeHandler', () => {
  it('leaves a bounced cheque awaiting collection, its settlements kept, holding the customer’s lock', async () => {
    const { sut, accounts, unitOfWork } = await makeSut();

    await sut.execute(awaited());

    const stored = await accounts.find(CUSTOMER_CODE);
    expect(stored?.isAwaiting('chq-530-594227', 'mv-3')).toBe(true);
    expect(stored?.activeSettlements()).toHaveLength(1);
    const [event] = accounts.dispatched as ChequeAwaitingCollection[];
    expect(event.receipt.label).toBe('چک 594227');
    expect(unitOfWork.lockKeysTaken()).toEqual([
      customerLockKey(CUSTOMER_CODE),
    ]);
  });

  it('refuses a second wait for the bounce as the sales data names it now', async () => {
    const { sut, salesDocuments } = await makeSut();
    await sut.execute(awaited());

    await expect(sut.execute(awaited(2))).rejects.toThrow(
      ChequeAlreadyAwaiting,
    );
    salesDocuments.receives(bounced(RECEIVED, 'mv-7'));
    await expect(sut.execute(awaited(2))).resolves.toBeUndefined();
  });
});
