import {
  accountSettling,
  allocatedToSales,
  CUSTOMER_CODE,
  deposit,
  owingFromBefore,
  prepaymentOf,
} from '@finance/application/support/account-fixtures';
import {
  ACCOUNT_NOW,
  accountHandler,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import { approvedWithBrdTerms } from '@finance/application/support/conversion-fixtures';
import {
  INVOICE_10800,
  INVOICE_10800_SOURCE,
  invoiceWithTerms,
} from '@finance/application/support/invoice-fixtures';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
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
    2,
    kind,
    id,
    'اشتباه ثبت شد',
    KARIMI,
  );
}

function makeInvoiceSut() {
  const fakes = accountWriteSources();
  const agreement = invoiceWithTerms();
  fakes.agreements.holds(agreement);
  const account = accountSettling(
    agreement.obligations()[0],
    5_000_000n,
    ACCOUNT_NOW,
    CUSTOMER_CODE,
    INVOICE_10800_SOURCE,
  );
  fakes.accounts.holds(account);
  return {
    sut: accountHandler(UndoSettlementHandler, fakes),
    ...fakes,
    allocationId: account.settlements()[0].id,
  };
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
      source: { document: 'proforma', reference: 'ref-1' },
      documentNumber: '1405090801',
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

  describe('of an invoice’s own obligation (area 3b)', () => {
    it('names it by its invoice, read once, without the invoice’s lock', async () => {
      const { sut, accounts, salesDocuments, unitOfWork, allocationId } =
        makeInvoiceSut();
      salesDocuments.holdsInvoices(INVOICE_10800);

      await sut.execute(undo(allocationId));

      const [event] = accounts.dispatched as AllocationUndone[];
      expect(event.obligation).toEqual({
        source: INVOICE_10800_SOURCE,
        documentNumber: '10800',
        title: 'قسط 1 فاکتور 10800',
      });
      expect(salesDocuments.invoicesAsked).toEqual([['inv-10800']]);
      expect(unitOfWork.lockKeysTaken()).toEqual(['finance:customer:02/1/002']);
    });

    it('works once the invoice is gone from the sales data, named by its reference', async () => {
      const { sut, accounts, salesDocuments, allocationId } = makeInvoiceSut();
      salesDocuments.holdsInvoices();

      await sut.execute(undo(allocationId));

      expect(
        (accounts.dispatched[0] as AllocationUndone).obligation,
      ).toMatchObject({
        documentNumber: null,
        title: 'قسط 1 فاکتور inv-10800',
      });
    });
  });

  it('names an opening obligation it takes an allocation off', async () => {
    const fakes = accountWriteSources();
    const account = owingFromBefore(
      allocatedToSales(CustomerAccount.opened(CUSTOMER_CODE), 'rcp-520-1'),
      { amount: 4_000_000n, dueDate: '2027-01-05' },
    );
    const [{ id }] = account.openingObligations();
    account.allocate(
      2,
      'rcp-520-1',
      deposit('520', 1_000_000n),
      [
        {
          amount: 1_000_000n,
          target: {
            found: 'obligation',
            obligation: account.openingTarget(id)!,
          },
        },
      ],
      {
        by: { userId: 'u', name: 'یاشار' },
        at: ACCOUNT_NOW,
        customerName: null,
      },
    );
    account.releaseEvents();
    fakes.accounts.holds(account);
    const sut = accountHandler(UndoSettlementHandler, fakes);

    await sut.execute(
      new UndoSettlementCommand(
        CUSTOMER_CODE,
        3,
        'allocation',
        account.settlements()[0].id,
        'اشتباه ثبت شد',
        KARIMI,
      ),
    );

    const [event] = fakes.accounts.dispatched as AllocationUndone[];
    expect(event.obligation).toEqual({
      source: { document: 'opening', reference: CUSTOMER_CODE },
      documentNumber: null,
      title: 'تعهد اولیه',
    });
  });
});
