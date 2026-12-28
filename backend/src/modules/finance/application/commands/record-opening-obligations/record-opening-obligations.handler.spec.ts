import { CustomerAccountNotFound } from '@finance/application/exceptions';
import { customerLockKey } from '@finance/application/service/customer-lock';
import {
  CUSTOMER_CODE,
  CUSTOMER_NAME,
} from '@finance/application/support/account-fixtures';
import {
  accountHandler,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { OpeningObligationsRecorded } from '@finance/domain/events/opening-obligations-recorded.event';
import { OpeningObligationAmountZero } from '@finance/domain/exceptions/opening-obligation-amount-zero.exception';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';

import { RecordOpeningObligationsCommand } from './record-opening-obligations.command';
import { RecordOpeningObligationsHandler } from './record-opening-obligations.handler';

function makeSut() {
  const fakes = accountWriteSources();
  return {
    sut: accountHandler(RecordOpeningObligationsHandler, fakes),
    ...fakes,
  };
}

const record = (detailCode: string, ...amounts: bigint[]) =>
  new RecordOpeningObligationsCommand(
    detailCode,
    0,
    amounts.map((amount) => ({
      amount,
      dueDate: CalendarDate.fromString('2027-01-05'),
    })),
    'بابت حساب قبلی',
    KARIMI,
  );

describe('RecordOpeningObligationsHandler', () => {
  it('records each row on the account, under the customer’s lock, in one write', async () => {
    const { sut, accounts, unitOfWork } = makeSut();

    await sut.execute(record(CUSTOMER_CODE, 4_000_000n, 6_000_000n));

    const stored = await accounts.find(CUSTOMER_CODE);
    expect(stored?.version()).toBe(1);
    expect(
      stored?.activeOpeningObligations().map(({ amount }) => amount),
    ).toEqual([4_000_000n, 6_000_000n]);
    const [event] = accounts.dispatched as OpeningObligationsRecorded[];
    expect(event.customerName).toBe(CUSTOMER_NAME);
    expect(unitOfWork.lockKeysTaken()).toEqual([
      customerLockKey(CUSTOMER_CODE),
    ]);
  });

  it('records nothing when one amount is 0', async () => {
    const { sut, accounts } = makeSut();

    await expect(
      sut.execute(record(CUSTOMER_CODE, 4_000_000n, 0n)),
    ).rejects.toThrow(OpeningObligationAmountZero);
    expect(await accounts.find(CUSTOMER_CODE)).toBeNull();
  });

  it('refuses a customer finance does not know', async () => {
    const { sut } = makeSut();

    await expect(sut.execute(record('09/9/999', 1n))).rejects.toThrow(
      CustomerAccountNotFound,
    );
  });

  it('records on an account with a record though the sales data names it nowhere', async () => {
    const { sut, accounts } = makeSut();
    accounts.holds(CustomerAccount.opened('09/9/999'));

    await sut.execute(record('09/9/999', 1n));

    const [event] = accounts.dispatched as OpeningObligationsRecorded[];
    expect(event.customerName).toBeNull();
  });
});
