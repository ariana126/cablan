import { customerLockKey } from '@finance/application/service/customer-lock';
import {
  allocatedToSales,
  CUSTOMER_CODE,
  deposit,
  prepaymentOf,
} from '@finance/application/support/account-fixtures';
import {
  ACCOUNT_NOW,
  accountHandler,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import { approvedWithBrdTerms } from '@finance/application/support/conversion-fixtures';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { CreditSpent } from '@finance/domain/events/credit-spent.event';
import { CreditBalanceExceeded } from '@finance/domain/exceptions/credit-balance-exceeded.exception';

import { SpendCreditCommand } from './spend-credit.command';
import { SpendCreditHandler } from './spend-credit.handler';

async function makeSut() {
  const fakes = accountWriteSources();
  const record = approvedWithBrdTerms(new Date('2026-12-03T06:30:00.000Z'));
  await fakes.statuses.save(record);
  const account = allocatedToSales(
    CustomerAccount.opened(CUSTOMER_CODE),
    'rcp-520-1',
  );
  account.moveToCredit(
    1,
    'rcp-520-1',
    deposit('520', 30_000_000n),
    12_000_000n,
    {
      by: { userId: 'u', name: 'یاشار' },
      at: ACCOUNT_NOW,
      customerName: null,
    },
  );
  account.releaseEvents();
  fakes.accounts.holds(account);
  const sut = accountHandler(SpendCreditHandler, fakes);
  return { sut, ...fakes, prepaymentId: prepaymentOf(record).id.asString() };
}

function spend(obligationId: string, amount: bigint): SpendCreditCommand {
  return new SpendCreditCommand(
    CUSTOMER_CODE,
    2,
    [
      {
        source: { document: 'proforma', reference: 'ref-1' },
        obligationId,
        amount,
      },
    ],
    KARIMI,
  );
}

describe('SpendCreditHandler', () => {
  it('spends the customer’s credit on a firm obligation, known by its pro-forma alone', async () => {
    const { sut, accounts, unitOfWork, prepaymentId } = await makeSut();

    await sut.execute(spend(prepaymentId, 12_000_000n));

    const saved = (await accounts.find(CUSTOMER_CODE))!;
    expect(saved.creditBalance()).toBe(0n);
    expect(
      saved.settledOn({
        source: { document: 'proforma', reference: 'ref-1' },
        obligationId: prepaymentId,
      }),
    ).toBe(12_000_000n);
    const [event] = accounts.dispatched as CreditSpent[];
    expect(event.customerName).toBe('الکتریک پارس');
    expect(unitOfWork.lockKeysTaken()).toEqual([
      customerLockKey(CUSTOMER_CODE),
    ]);
  });

  it('refuses more than the credit balance', async () => {
    const { sut, prepaymentId } = await makeSut();

    await expect(sut.execute(spend(prepaymentId, 12_000_001n))).rejects.toThrow(
      CreditBalanceExceeded,
    );
  });
});
