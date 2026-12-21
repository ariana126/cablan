import {
  CUSTOMER_CODE,
  deposit,
} from '@finance/application/support/account-fixtures';
import {
  ACCOUNT_NOW,
  accountHandler,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { ReceiptBroughtBack } from '@finance/domain/events/receipt-brought-back.event';
import { ReceiptNotSetAside } from '@finance/domain/exceptions/receipt-not-set-aside.exception';

import { BringBackReceiptCommand } from './bring-back-receipt.command';
import { BringBackReceiptHandler } from './bring-back-receipt.handler';

function makeSut() {
  const fakes = accountWriteSources();
  const account = CustomerAccount.opened(CUSTOMER_CODE);
  account.setAside(0, 'rcp-513-1', deposit('513', 4_305_000n), 'دلیل', {
    by: { userId: 'u', name: 'یاشار' },
    at: ACCOUNT_NOW,
    customerName: null,
  });
  account.releaseEvents();
  fakes.accounts.holds(account);
  return { sut: accountHandler(BringBackReceiptHandler, fakes), ...fakes };
}

describe('BringBackReceiptHandler', () => {
  it('brings back a receipt the sales data no longer holds, named by its reference', async () => {
    const { sut, accounts } = makeSut();

    await sut.execute(
      new BringBackReceiptCommand(
        CUSTOMER_CODE,
        1,
        'rcp-513-1',
        'اشتباه بود',
        KARIMI,
      ),
    );

    const stored = await accounts.find(CUSTOMER_CODE);
    expect(stored?.isSetAside('rcp-513-1')).toBe(false);
    const [event] = accounts.dispatched as ReceiptBroughtBack[];
    expect(event.receipt.label).toBe('دریافت rcp-513-1');
  });

  it('refuses a receipt not set aside', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(
        new BringBackReceiptCommand(
          CUSTOMER_CODE,
          1,
          'rcp-520-1',
          'دلیل',
          KARIMI,
        ),
      ),
    ).rejects.toThrow(ReceiptNotSetAside);
  });
});
