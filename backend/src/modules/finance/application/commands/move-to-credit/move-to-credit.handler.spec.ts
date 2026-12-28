import { customerLockKey } from '@finance/application/service/customer-lock';
import {
  allocatedToSales,
  CUSTOMER_CODE,
  deposit,
} from '@finance/application/support/account-fixtures';
import {
  accountHandler,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { MovedToCredit } from '@finance/domain/events/moved-to-credit.event';
import { ReceiptAmountExceeded } from '@finance/domain/exceptions/receipt-amount-exceeded.exception';

import { MoveToCreditCommand } from './move-to-credit.command';
import { MoveToCreditHandler } from './move-to-credit.handler';

function makeSut() {
  const fakes = accountWriteSources();
  fakes.accounts.holds(
    allocatedToSales(CustomerAccount.opened(CUSTOMER_CODE), 'rcp-520-1'),
  );
  fakes.salesDocuments.receives(deposit('520', 30_000_000n));
  return { sut: accountHandler(MoveToCreditHandler, fakes), ...fakes };
}

function move(amount: bigint): MoveToCreditCommand {
  return new MoveToCreditCommand(CUSTOMER_CODE, 1, 'rcp-520-1', amount, KARIMI);
}

describe('MoveToCreditHandler', () => {
  it('moves part of a receipt to the customer’s credit, holding the customer’s lock', async () => {
    const { sut, accounts, unitOfWork } = makeSut();

    await sut.execute(move(12_000_000n));

    const stored = await accounts.find(CUSTOMER_CODE);
    expect(stored?.creditBalance()).toBe(12_000_000n);
    expect(accounts.dispatched[0]).toBeInstanceOf(MovedToCredit);
    expect(unitOfWork.lockKeysTaken()).toEqual([
      customerLockKey(CUSTOMER_CODE),
    ]);
  });

  it('refuses more than the receipt has unallocated, saving nothing', async () => {
    const { sut, accounts } = makeSut();

    await expect(sut.execute(move(30_000_001n))).rejects.toThrow(
      ReceiptAmountExceeded,
    );
    expect(accounts.saves).toBe(0);
  });
});
