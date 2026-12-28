import { customerLockKey } from '@finance/application/service/customer-lock';
import {
  allocatedToSales,
  CUSTOMER_CODE,
  deposit,
} from '@finance/application/support/account-fixtures';
import {
  ACCOUNT_NOW,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { ReceiptAllocatedToSales } from '@finance/domain/events/receipt-allocated-to-sales.event';
import { ReceiptSetAside } from '@finance/domain/events/receipt-set-aside.event';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { ReceiptNotFound } from '@finance/domain/exceptions/receipt-not-found.exception';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';

import { AllocateReceiptToSalesCommand } from './allocate-receipt-to-sales/allocate-receipt-to-sales.command';
import { AllocateReceiptToSalesHandler } from './allocate-receipt-to-sales/allocate-receipt-to-sales.handler';
import { SetAsideReceiptCommand } from './set-aside-receipt/set-aside-receipt.command';
import { SetAsideReceiptHandler } from './set-aside-receipt/set-aside-receipt.handler';

const RECEIPT = 'rcp-520-1';
const REASON = 'واریز وام شریک است';

type Fakes = ReturnType<typeof accountWriteSources>;

/** Both decisions, each run as its handler runs it. */
const DECISIONS = [
  {
    kind: 'to-sales' as const,
    event: ReceiptAllocatedToSales,
    decide: (fakes: Fakes, version = 0) =>
      new AllocateReceiptToSalesHandler(...dependencies(fakes)).execute(
        new AllocateReceiptToSalesCommand(
          CUSTOMER_CODE,
          version,
          RECEIPT,
          REASON,
          KARIMI,
        ),
      ),
  },
  {
    kind: 'set-aside' as const,
    event: ReceiptSetAside,
    decide: (fakes: Fakes, version = 0) =>
      new SetAsideReceiptHandler(...dependencies(fakes)).execute(
        new SetAsideReceiptCommand(
          CUSTOMER_CODE,
          version,
          RECEIPT,
          REASON,
          KARIMI,
        ),
      ),
  },
];

function dependencies(fakes: Fakes) {
  return [
    fakes.salesDocuments,
    fakes.startDates,
    fakes.accounts,
    fakes.displayNames,
    fakes.clock,
    fakes.unitOfWork,
  ] as const;
}

/** The sources refuse a read of the sales data under the lock. */
function sourcesHolding(...receipts: ReturnType<typeof deposit>[]): Fakes {
  const fakes = accountWriteSources();
  fakes.salesDocuments.receives(...receipts);
  return fakes;
}

describe.each(DECISIONS)(
  'a decision on a receipt: $kind',
  ({ kind, event, decide }) => {
    it('is kept on the account it opens, by whom and when, holding the customer’s lock after one read of the sales data', async () => {
      const fakes = sourcesHolding(deposit('520', 20_000_000n));

      await decide(fakes);

      const stored = await fakes.accounts.find(CUSTOMER_CODE);
      expect(stored?.version()).toBe(1);
      expect(stored?.decisionsOf(RECEIPT)).toEqual([
        expect.objectContaining({
          kind,
          reason: REASON,
          by: { userId: KARIMI.asString(), name: 'کریمی' },
          at: ACCOUNT_NOW,
        }),
      ]);
      expect(fakes.accounts.dispatched).toEqual([expect.any(event)]);
      expect(fakes.unitOfWork.lockKeysTaken()).toEqual([
        customerLockKey(CUSTOMER_CODE),
      ]);
      expect(fakes.salesDocuments.receiptReads).toBe(1);
    });

    it('is refused when another write commits while the sales data is read', async () => {
      const fakes = sourcesHolding(deposit('520', 20_000_000n));
      fakes.salesDocuments.commitsDuringRead('receipts', () => {
        fakes.accounts.holds(
          allocatedToSales(CustomerAccount.opened(CUSTOMER_CODE), 'rcp-514-1'),
        );
        return Promise.resolve();
      });

      await expect(decide(fakes)).rejects.toThrow(CustomerAccountChanged);
      expect(fakes.accounts.saves).toBe(0);
    });

    it('finds no receipt dated before the start date', async () => {
      const fakes = sourcesHolding(
        deposit('520', 20_000_000n, {
          date: CalendarDate.fromString('2026-10-22'),
        }),
      );

      await expect(decide(fakes)).rejects.toThrow(ReceiptNotFound);
      expect(fakes.accounts.saves).toBe(0);
    });
  },
);
