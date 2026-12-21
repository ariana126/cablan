import { CustomerAccountNotFound } from '@finance/application/exceptions';
import { CUSTOMER_CODE } from '@finance/application/support/account-fixtures';
import {
  accountHandler,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import { OpeningCreditSet } from '@finance/domain/events/opening-credit-set.event';

import { SetOpeningCreditCommand } from './set-opening-credit.command';
import { SetOpeningCreditHandler } from './set-opening-credit.handler';

function makeSut() {
  const fakes = accountWriteSources();
  return { sut: accountHandler(SetOpeningCreditHandler, fakes), ...fakes };
}

describe('SetOpeningCreditHandler', () => {
  it('sets the opening credit of a customer known by a pro-forma, named as the sales data names it', async () => {
    const { sut, accounts } = makeSut();

    await sut.execute(
      new SetOpeningCreditCommand(
        CUSTOMER_CODE,
        0,
        5_000_000n,
        'مانده پیش از شروع',
        KARIMI,
      ),
    );

    const stored = await accounts.find(CUSTOMER_CODE);
    expect(stored?.openingCredit()).toBe(5_000_000n);
    const [event] = accounts.dispatched as OpeningCreditSet[];
    expect(event.customerName).toBe('الکتریک پارس');
    expect([event.from, event.to]).toEqual(['0', '5000000']);
  });

  it('refuses a customer finance does not know', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(
        new SetOpeningCreditCommand('09/9/999', 0, 1n, 'دلیل', KARIMI),
      ),
    ).rejects.toThrow(CustomerAccountNotFound);
  });
});
