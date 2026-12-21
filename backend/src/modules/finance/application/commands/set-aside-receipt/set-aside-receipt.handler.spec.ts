import { customerLockKey } from '@finance/application/service/customer-lock';
import {
  CUSTOMER_CODE,
  deposit,
} from '@finance/application/support/account-fixtures';
import {
  accountHandler,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import { ReceiptSetAside } from '@finance/domain/events/receipt-set-aside.event';
import { ReasonRequired } from '@finance/domain/exceptions/reason-required.exception';

import { SetAsideReceiptCommand } from './set-aside-receipt.command';
import { SetAsideReceiptHandler } from './set-aside-receipt.handler';

function makeSut() {
  const fakes = accountWriteSources();
  fakes.salesDocuments.receives(
    deposit('513', 4_305_000n, { description: 'تعدیل حساب مس' }),
  );
  return { sut: accountHandler(SetAsideReceiptHandler, fakes), ...fakes };
}

describe('SetAsideReceiptHandler', () => {
  it('sets a receipt aside with a reason, holding the customer’s lock', async () => {
    const { sut, accounts, unitOfWork } = makeSut();

    await sut.execute(
      new SetAsideReceiptCommand(
        CUSTOMER_CODE,
        0,
        'rcp-513-1',
        'تسویه کالایی مس',
        KARIMI,
      ),
    );

    const stored = await accounts.find(CUSTOMER_CODE);
    expect(stored?.isSetAside('rcp-513-1')).toBe(true);
    const [event] = accounts.dispatched as ReceiptSetAside[];
    expect(event.receipt.description).toBe('تعدیل حساب مس');
    expect(unitOfWork.lockKeysTaken()).toEqual([
      customerLockKey(CUSTOMER_CODE),
    ]);
  });

  it('refuses a missing reason', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(
        new SetAsideReceiptCommand(CUSTOMER_CODE, 0, 'rcp-513-1', '  ', KARIMI),
      ),
    ).rejects.toThrow(ReasonRequired);
  });
});
