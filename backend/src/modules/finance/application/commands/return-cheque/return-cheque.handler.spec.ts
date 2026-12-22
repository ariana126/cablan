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
import { ChequeReturnedToUnpaid } from '@finance/domain/events/cheque-returned-to-unpaid.event';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { ReasonRequired } from '@finance/domain/exceptions/reason-required.exception';

import { ReturnChequeCommand } from './return-cheque.command';
import { ReturnChequeHandler } from './return-cheque.handler';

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
  return { sut: accountHandler(ReturnChequeHandler, fakes), ...fakes };
}

function returned(reason = 'برگشت خورد') {
  return new ReturnChequeCommand(
    CUSTOMER_CODE,
    1,
    'chq-530-594227',
    reason,
    KARIMI,
  );
}

describe('ReturnChequeHandler', () => {
  it('returns a bounced cheque to unpaid, holding the customer’s lock', async () => {
    const { sut, accounts, unitOfWork } = await makeSut();

    await sut.execute(returned());

    const stored = await accounts.find(CUSTOMER_CODE);
    expect(stored?.activeSettlements()).toEqual([]);
    expect(stored?.version()).toBe(2);
    expect(unitOfWork.lockKeysTaken()).toEqual([
      customerLockKey(CUSTOMER_CODE),
    ]);
  });

  it('names the obligations owing again as the sales data has them now', async () => {
    const { sut, accounts } = await makeSut();

    await sut.execute(returned());

    const [event] = accounts.dispatched as ChequeReturnedToUnpaid[];
    expect(event.receipt.label).toBe('چک 594227');
    expect(event.allocations).toEqual([
      {
        source: { document: 'proforma', reference: 'ref-1' },
        documentNumber: '1405090801',
        title: 'پیش‌پرداخت',
        amount: '5000000',
      },
    ]);
  });

  it('refuses as changed an account that, under the lock, settles what the reads before it did not describe', async () => {
    const { sut, accounts } = await makeSut();
    // Read before the lock: nobody had acted on it yet.
    jest.spyOn(accounts, 'find').mockResolvedValueOnce(null);

    await expect(sut.execute(returned())).rejects.toBeInstanceOf(
      CustomerAccountChanged,
    );
    expect(accounts.saves).toBe(0);
  });

  it('refuses a missing reason, saving nothing', async () => {
    const { sut, accounts } = await makeSut();

    await expect(sut.execute(returned('  '))).rejects.toThrow(ReasonRequired);
    expect(accounts.saves).toBe(0);
  });
});
