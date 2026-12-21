import {
  accountSettling,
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
import { AllocationUndone } from '@finance/domain/events/allocation-undone.event';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { SettlementNotFound } from '@finance/domain/exceptions/settlement-not-found.exception';

import { UndoSettlementCommand } from './undo-settlement.command';
import { UndoSettlementHandler } from './undo-settlement.handler';

async function makeSut() {
  const fakes = accountWriteSources();
  const record = approvedWithBrdTerms(new Date('2026-12-03T06:30:00.000Z'));
  await fakes.statuses.save(record);
  const account = accountSettling(
    prepaymentOf(record),
    13_000_000n,
    ACCOUNT_NOW,
  );
  fakes.accounts.holds(account);
  const sut = accountHandler(UndoSettlementHandler, fakes);
  return {
    sut,
    ...fakes,
    allocationId: account.settlements()[0].id,
  };
}

function undo(id: string, kind: 'allocation' | 'credit-spend' = 'allocation') {
  return new UndoSettlementCommand(
    CUSTOMER_CODE,
    1,
    kind,
    id,
    'اشتباه ثبت شد',
    KARIMI,
  );
}

describe('UndoSettlementHandler', () => {
  it('undoes an allocation, naming its receipt and obligation as the sales data has them now', async () => {
    const { sut, salesDocuments, accounts, allocationId } = await makeSut();
    // Moved to another customer since: read by reference.
    salesDocuments.receives(
      deposit('520', 30_000_000n, {
        customer: { detailCode: '02/5/620', name: 'دیگری' },
      }),
    );

    await sut.execute(undo(allocationId));

    const stored = await accounts.find(CUSTOMER_CODE);
    expect(stored?.activeSettlements()).toEqual([]);
    const [event] = accounts.dispatched as AllocationUndone[];
    expect(event).toBeInstanceOf(AllocationUndone);
    expect(event.reason).toBe('اشتباه ثبت شد');
    expect(event.receipt).toEqual({
      reference: 'rcp-520-1',
      label: 'دریافت سند 520',
      description: 'واریز به ملی 6007',
    });
    expect(event.obligation).toEqual({
      proformaReference: 'ref-1',
      proformaNumber: '1405090801',
      title: 'پیش‌پرداخت',
    });
  });

  it('refuses as changed an account that, under the lock, concerns what the reads before it did not describe', async () => {
    const { sut, accounts, allocationId } = await makeSut();
    // Read before the lock: nobody had acted on it yet.
    jest.spyOn(accounts, 'find').mockResolvedValueOnce(null);

    await expect(sut.execute(undo(allocationId))).rejects.toBeInstanceOf(
      CustomerAccountChanged,
    );
    expect(accounts.saves).toBe(0);
  });

  it('names a receipt the sales data no longer holds by its reference', async () => {
    const { sut, accounts, allocationId } = await makeSut();

    await sut.execute(undo(allocationId));

    expect((accounts.dispatched[0] as AllocationUndone).receipt.label).toBe(
      'دریافت rcp-520-1',
    );
  });

  it('refuses an id of another kind of settlement', async () => {
    const { sut, allocationId } = await makeSut();

    await expect(
      sut.execute(undo(allocationId, 'credit-spend')),
    ).rejects.toThrow(SettlementNotFound);
  });
});
