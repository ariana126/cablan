import {
  CUSTOMER_CODE,
  CUSTOMER_NAME,
  owingFromBefore,
} from '@finance/application/support/account-fixtures';
import {
  accountHandler,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { OpeningObligationUndone } from '@finance/domain/events/opening-obligation-undone.event';
import { OpeningObligationNotFound } from '@finance/domain/exceptions/opening-obligation-not-found.exception';

import { UndoOpeningObligationCommand } from './undo-opening-obligation.command';
import { UndoOpeningObligationHandler } from './undo-opening-obligation.handler';

function makeSut() {
  const fakes = accountWriteSources();
  const account = owingFromBefore(CustomerAccount.opened(CUSTOMER_CODE), {
    amount: 4_000_000n,
    dueDate: '2027-01-05',
  });
  fakes.accounts.holds(account);
  return {
    sut: accountHandler(UndoOpeningObligationHandler, fakes),
    ...fakes,
    openingId: account.openingObligations()[0].id,
  };
}

const undo = (openingObligationId: string) =>
  new UndoOpeningObligationCommand(
    CUSTOMER_CODE,
    1,
    openingObligationId,
    'مبلغ اشتباه وارد شد',
    KARIMI,
  );

describe('UndoOpeningObligationHandler', () => {
  it('marks it undone and keeps it, naming the customer in the event', async () => {
    const { sut, accounts, openingId } = makeSut();

    await sut.execute(undo(openingId));

    const stored = await accounts.find(CUSTOMER_CODE);
    expect(stored?.activeOpeningObligations()).toEqual([]);
    expect(stored?.openingObligations()).toHaveLength(1);
    const [event] = accounts.dispatched as OpeningObligationUndone[];
    expect(event.customerName).toBe(CUSTOMER_NAME);
  });

  it('refuses one the account does not hold', async () => {
    const { sut } = makeSut();

    await expect(sut.execute(undo('nothing'))).rejects.toThrow(
      OpeningObligationNotFound,
    );
  });
});
