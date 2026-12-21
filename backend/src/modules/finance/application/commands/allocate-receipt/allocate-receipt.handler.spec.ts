import { CustomerAccountNotFound } from '@finance/application/exceptions';
import { customerLockKey } from '@finance/application/service/customer-lock';
import {
  accountSettling,
  CUSTOMER_CODE,
  CUSTOMER_NAME,
  deposit,
  prepaymentOf,
} from '@finance/application/support/account-fixtures';
import {
  ACCOUNT_NOW,
  accountHandler,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { ReceiptAllocated } from '@finance/domain/events/receipt-allocated.event';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { ObligationNotFound } from '@finance/domain/exceptions/obligation-not-found.exception';
import { ObligationOfAnotherCustomer } from '@finance/domain/exceptions/obligation-of-another-customer.exception';
import { ProformaSettledFromAnotherAccount } from '@finance/domain/exceptions/proforma-settled-from-another-account.exception';
import { ReceiptNotFound } from '@finance/domain/exceptions/receipt-not-found.exception';
import { SettlementProformaNotFound } from '@finance/domain/exceptions/settlement-proforma-not-found.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { SettledObligations } from '@finance/domain/value/settled-obligations';

import { AllocateReceiptCommand } from './allocate-receipt.command';
import { AllocateReceiptHandler } from './allocate-receipt.handler';

const APPROVED_AT = new Date('2026-12-03T06:30:00.000Z');

async function makeSut() {
  const fakes = accountWriteSources();
  const record = approvedWithBrdTerms(APPROVED_AT);
  await fakes.statuses.save(record);
  fakes.salesDocuments.receives(deposit('520', 30_000_000n));
  const sut = accountHandler(AllocateReceiptHandler, fakes);
  return {
    sut,
    ...fakes,
    record,
    prepaymentId: prepaymentOf(record).id.asString(),
  };
}

function allocate(
  rows: { proformaReference?: string; obligationId: string; amount: bigint }[],
  overrides: {
    detailCode?: string;
    expectedVersion?: number;
    receipt?: string;
  } = {},
): AllocateReceiptCommand {
  return new AllocateReceiptCommand(
    overrides.detailCode ?? CUSTOMER_CODE,
    overrides.expectedVersion ?? 0,
    overrides.receipt ?? 'rcp-520-1',
    rows.map((row) => ({ proformaReference: 'ref-1', ...row })),
    KARIMI,
  );
}

describe('AllocateReceiptHandler', () => {
  it('allocates a receipt to the customer’s firm obligation, saving the account and its event', async () => {
    const { sut, accounts, prepaymentId } = await makeSut();

    await sut.execute(
      allocate([{ obligationId: prepaymentId, amount: 13_000_000n }]),
    );

    const saved = (await accounts.find(CUSTOMER_CODE))!;
    expect(saved.version()).toBe(1);
    expect(
      saved.settledOn({
        proformaReference: 'ref-1',
        obligationId: prepaymentId,
      }),
    ).toBe(13_000_000n);
    expect(saved.entries()[0].by).toEqual({
      userId: KARIMI.asString(),
      name: 'کریمی',
    });
    expect(saved.entries()[0].at).toEqual(ACCOUNT_NOW);
    const [event] = accounts.dispatched as ReceiptAllocated[];
    expect(event).toBeInstanceOf(ReceiptAllocated);
    expect(event.customerName).toBe(CUSTOMER_NAME);
    expect(event.receipt.label).toBe('دریافت سند 520');
    expect(event.allocations).toEqual([
      {
        proformaReference: 'ref-1',
        proformaNumber: '1405090801',
        title: 'پیش‌پرداخت',
        amount: '13000000',
      },
    ]);
  });

  it('holds the lock of the customer and of each named pro-forma’s customer now, sorted', async () => {
    const { sut, salesDocuments, unitOfWork, prepaymentId } = await makeSut();
    salesDocuments.answers({
      ...CONVERSION_PROFORMA,
      customer: { detailCode: '02/0/001', name: 'دیگری' },
    });

    await expect(
      sut.execute(allocate([{ obligationId: prepaymentId, amount: 1n }])),
    ).rejects.toThrow(ObligationOfAnotherCustomer);
    expect(unitOfWork.lockKeysTaken()).toEqual([
      customerLockKey('02/0/001'),
      customerLockKey(CUSTOMER_CODE),
    ]);
  });

  it('reads the sales data before the lock, never under it', async () => {
    const { sut, salesDocuments, unitOfWork, prepaymentId } = await makeSut();
    let readsUnderLock = 0;
    salesDocuments.refusesReadsWhile(() => {
      if (unitOfWork.isOpen()) readsUnderLock += 1;
      return false;
    });

    await sut.execute(
      allocate([{ obligationId: prepaymentId, amount: 13_000_000n }]),
    );

    expect(salesDocuments.receiptReads).toBe(1);
    expect(readsUnderLock).toBe(0);
  });

  it('refuses a customer finance does not know, before the version', async () => {
    const { sut, prepaymentId, accounts } = await makeSut();

    await expect(
      sut.execute(
        allocate([{ obligationId: prepaymentId, amount: 1n }], {
          detailCode: '09/9/999',
          expectedVersion: 7,
        }),
      ),
    ).rejects.toThrow(CustomerAccountNotFound);
    expect(accounts.saves).toBe(0);
  });

  it('opens the account of a customer known by a pro-forma alone, then looks for the receipt', async () => {
    const { sut, salesDocuments, prepaymentId } = await makeSut();
    salesDocuments.receives();

    await expect(
      sut.execute(allocate([{ obligationId: prepaymentId, amount: 1n }])),
    ).rejects.toThrow(ReceiptNotFound);
  });

  it('refuses a receipt of the customer dated before the start date as not found', async () => {
    const { sut, salesDocuments, prepaymentId } = await makeSut();
    salesDocuments.receives(
      deposit('520', 30_000_000n, {
        date: approvedWithBrdTerms(APPROVED_AT).approvalDate()!.plusDays(-60),
      }),
    );

    await expect(
      sut.execute(allocate([{ obligationId: prepaymentId, amount: 1n }])),
    ).rejects.toThrow(ReceiptNotFound);
  });

  it('refuses a row naming a pro-forma not in the sales data now', async () => {
    const { sut } = await makeSut();

    await expect(
      sut.execute(
        allocate([
          { proformaReference: 'ref-9', obligationId: 'x', amount: 1n },
        ]),
      ),
    ).rejects.toThrow(SettlementProformaNotFound);
  });

  it('refuses a row naming an obligation the pro-forma’s record lacks', async () => {
    const { sut } = await makeSut();

    await expect(
      sut.execute(
        allocate([{ obligationId: 'not-an-obligation', amount: 1n }]),
      ),
    ).rejects.toThrow(ObligationNotFound);
  });

  it('refuses a pro-forma with a settlement from another customer’s account', async () => {
    const { sut, accounts, record, prepaymentId } = await makeSut();
    accounts.holds(
      accountSettling(
        prepaymentOf(record),
        1_000_000n,
        ACCOUNT_NOW,
        '02/5/620',
      ),
    );

    await expect(
      sut.execute(allocate([{ obligationId: prepaymentId, amount: 1n }])),
    ).rejects.toThrow(ProformaSettledFromAnotherAccount);
  });

  it('titles an invoice’s firm obligation with the invoice’s number', async () => {
    const { sut, salesDocuments, statuses, accounts, record } = await makeSut();
    const invoice = linkedInvoice('10347', 20_000_000n);
    salesDocuments.links(invoice);
    const proposal = record.proposeConversion(invoice, CONVERSION_PROFORMA);
    const loaded = (await statuses.find('ref-1')) as ProformaStatus;
    loaded.convertInvoice(
      3,
      invoice,
      20_000_000n,
      {
        firm: proposal.firm,
        shrinks: proposal.shrinks.map((row) => ({
          obligationId: row.obligationId,
          shrink: row.shrink,
          remainderDueDate: row.remainderDueDate,
        })),
      },
      null,
      {
        proforma: CONVERSION_PROFORMA,
        by: { userId: 'u', name: 'یاشار' },
        at: ACCOUNT_NOW,
        settled: SettledObligations.none(),
      },
    );
    await statuses.save(loaded);
    const firm = loaded
      .obligations()
      .find((each) => each.isActive() && each.isFromConversion())!;

    await sut.execute(
      allocate([{ obligationId: firm.id.asString(), amount: 1_000_000n }]),
    );

    const [event] = accounts.dispatched as ReceiptAllocated[];
    expect(event.allocations[0].title).toBe(`${firm.termTitle} فاکتور 10347`);
  });

  it('refuses a save that lost the race to another write on the account', async () => {
    const { sut, accounts, prepaymentId } = await makeSut();
    accounts.commitsBeforeNextSave(() => {
      const other = CustomerAccount.opened(CUSTOMER_CODE);
      other.setAside(0, 'rcp-999-1', deposit('999', 1n), 'دلیل', {
        by: { userId: 'u', name: 'یاشار' },
        at: ACCOUNT_NOW,
        customerName: null,
      });
      return other;
    });

    await expect(
      sut.execute(allocate([{ obligationId: prepaymentId, amount: 1n }])),
    ).rejects.toThrow(CustomerAccountChanged);
  });
});
