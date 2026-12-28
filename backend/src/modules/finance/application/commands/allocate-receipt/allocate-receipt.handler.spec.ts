import { CustomerAccountNotFound } from '@finance/application/exceptions';
import { customerLockKey } from '@finance/application/service/customer-lock';
import {
  accountSettling,
  allocatedToSales,
  CUSTOMER_CODE,
  CUSTOMER_NAME,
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
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';
import {
  INVOICE_10800,
  INVOICE_10800_SOURCE,
  INVOICE_CUSTOMER,
  invoiceWithTerms,
} from '@finance/application/support/invoice-fixtures';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { ReceiptAllocated } from '@finance/domain/events/receipt-allocated.event';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { InvoiceObligationNotFound } from '@finance/domain/exceptions/invoice-obligation-not-found.exception';
import { InvoiceSettledFromAnotherAccount } from '@finance/domain/exceptions/invoice-settled-from-another-account.exception';
import { ObligationNotFound } from '@finance/domain/exceptions/obligation-not-found.exception';
import { ObligationOfAnotherCustomer } from '@finance/domain/exceptions/obligation-of-another-customer.exception';
import { OpeningObligationNotFound } from '@finance/domain/exceptions/opening-obligation-not-found.exception';
import { ProformaSettledFromAnotherAccount } from '@finance/domain/exceptions/proforma-settled-from-another-account.exception';
import { ReceiptNotFound } from '@finance/domain/exceptions/receipt-not-found.exception';
import { ReceiptNotToSales } from '@finance/domain/exceptions/receipt-not-to-sales.exception';
import { SalesInvoiceNotFound } from '@finance/domain/exceptions/sales-invoice-not-found.exception';
import { SettlementProformaNotFound } from '@finance/domain/exceptions/settlement-proforma-not-found.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { ObligationSource } from '@finance/domain/value/account-amounts';
import { SettledObligations } from '@finance/domain/value/settled-obligations';

import { AllocateReceiptCommand } from './allocate-receipt.command';
import { AllocateReceiptHandler } from './allocate-receipt.handler';

const APPROVED_AT = new Date('2026-12-03T06:30:00.000Z');

/** Receipt 520 of the customer's, allocated to sales (version 1) unless `pending`. */
async function makeSut({ pending = false } = {}) {
  const fakes = accountWriteSources();
  if (!pending) {
    fakes.accounts.holds(
      allocatedToSales(CustomerAccount.opened(CUSTOMER_CODE), 'rcp-520-1'),
    );
  }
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
  rows: { source?: ObligationSource; obligationId: string; amount: bigint }[],
  overrides: {
    detailCode?: string;
    expectedVersion?: number;
    receipt?: string;
  } = {},
): AllocateReceiptCommand {
  return new AllocateReceiptCommand(
    overrides.detailCode ?? CUSTOMER_CODE,
    overrides.expectedVersion ?? 1,
    overrides.receipt ?? 'rcp-520-1',
    rows.map((row) => ({
      source: { document: 'proforma' as const, reference: 'ref-1' },
      ...row,
    })),
    KARIMI,
  );
}

async function makeInvoiceSut(invoice = INVOICE_10800) {
  const made = await makeSut();
  made.accounts.holds(
    allocatedToSales(
      CustomerAccount.opened(INVOICE_CUSTOMER.detailCode),
      'rcp-520-1',
    ),
  );
  const agreement = invoiceWithTerms(invoice);
  made.agreements.holds(agreement);
  made.salesDocuments.holdsInvoices(invoice);
  made.salesDocuments.receives(
    deposit('520', 30_000_000n, { customer: INVOICE_CUSTOMER }),
  );
  return {
    ...made,
    agreement,
    instalmentId: agreement.obligations()[0].id.asString(),
  };
}

const pay = (obligationId: string, amount: bigint, reference?: string) =>
  allocate(
    [
      {
        source: {
          document: 'invoice',
          reference: reference ?? 'inv-10800',
        },
        obligationId,
        amount,
      },
    ],
    { detailCode: INVOICE_CUSTOMER.detailCode },
  );

describe('AllocateReceiptHandler', () => {
  it('allocates a receipt to the customer’s firm obligation, saving the account and its event', async () => {
    const { sut, accounts, prepaymentId } = await makeSut();

    await sut.execute(
      allocate([{ obligationId: prepaymentId, amount: 13_000_000n }]),
    );

    const saved = (await accounts.find(CUSTOMER_CODE))!;
    expect(saved.version()).toBe(2);
    expect(
      saved.settledOn({
        source: { document: 'proforma', reference: 'ref-1' },
        obligationId: prepaymentId,
      }),
    ).toBe(13_000_000n);
    expect(saved.entries().at(-1)?.by).toEqual({
      userId: KARIMI.asString(),
      name: 'کریمی',
    });
    expect(saved.entries().at(-1)?.at).toEqual(ACCOUNT_NOW);
    const [event] = accounts.dispatched as ReceiptAllocated[];
    expect(event).toBeInstanceOf(ReceiptAllocated);
    expect(event.customerName).toBe(CUSTOMER_NAME);
    expect(event.receipt.label).toBe('دریافت سند 520');
    expect(event.allocations).toEqual([
      {
        source: { document: 'proforma', reference: 'ref-1' },
        documentNumber: '1405090801',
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
    const { sut, salesDocuments, prepaymentId } = await makeSut({
      pending: true,
    });
    salesDocuments.receives();

    await expect(
      sut.execute(
        allocate([{ obligationId: prepaymentId, amount: 1n }], {
          expectedVersion: 0,
        }),
      ),
    ).rejects.toThrow(ReceiptNotFound);
  });

  it('refuses a receipt the treasurer has not decided on, saving nothing', async () => {
    const { sut, accounts, prepaymentId } = await makeSut({ pending: true });

    await expect(
      sut.execute(
        allocate([{ obligationId: prepaymentId, amount: 1n }], {
          expectedVersion: 0,
        }),
      ),
    ).rejects.toThrow(ReceiptNotToSales);
    expect(accounts.saves).toBe(0);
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
          {
            source: { document: 'proforma', reference: 'ref-9' },
            obligationId: 'x',
            amount: 1n,
          },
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
        invoicesWithDecidedReturns: new Set<string>(),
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
      const other = allocatedToSales(
        CustomerAccount.opened(CUSTOMER_CODE),
        'rcp-520-1',
      );
      other.setAsideReceipt(1, 'rcp-999-1', deposit('999', 1n), 'دلیل', {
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

  describe('to an invoice’s own obligations (area 3b)', () => {
    it('settles one, named by the invoice, holding the customer’s and the invoice’s lock', async () => {
      const { sut, accounts, unitOfWork, instalmentId } =
        await makeInvoiceSut();

      await sut.execute(pay(instalmentId, 5_000_000n));

      const [event] = accounts.dispatched as ReceiptAllocated[];
      expect(event.allocations).toEqual([
        {
          source: INVOICE_10800_SOURCE,
          documentNumber: '10800',
          title: 'قسط 1 فاکتور 10800',
          amount: '5000000',
        },
      ]);
      expect(unitOfWork.lockKeysTaken()).toEqual([
        'finance:customer:02/5/700',
        'finance:invoice:inv-10800',
      ]);
    });

    it('pays an invoice linked after its terms were entered', async () => {
      const { sut, accounts, salesDocuments, instalmentId } =
        await makeInvoiceSut();
      salesDocuments.leavesUnlinked();
      salesDocuments.holdsInvoices({ ...INVOICE_10800, amount: 0n });

      await sut.execute(pay(instalmentId, 5_000_000n));

      const saved = await accounts.find('02/5/700');
      expect(
        saved?.settledOn({
          source: INVOICE_10800_SOURCE,
          obligationId: instalmentId,
        }),
      ).toBe(5_000_000n);
    });

    it('refuses an invoice with a settlement from another customer’s account', async () => {
      const { sut, accounts, agreement, instalmentId } = await makeInvoiceSut();
      accounts.holds(
        accountSettling(
          agreement.obligations()[0],
          20_000_000n,
          ACCOUNT_NOW,
          '02/9/900',
          INVOICE_10800_SOURCE,
        ),
      );

      await expect(sut.execute(pay(instalmentId, 1n))).rejects.toThrow(
        InvoiceSettledFromAnotherAccount,
      );
    });

    it('refuses an invoice not in the sales data, or dated before the start date', async () => {
      const { sut, salesDocuments, instalmentId } = await makeInvoiceSut();
      salesDocuments.holdsInvoices({
        ...INVOICE_10800,
        date: INVOICE_10800.date.plusDays(-90),
      });

      await expect(sut.execute(pay(instalmentId, 1n))).rejects.toThrow(
        SalesInvoiceNotFound,
      );
      salesDocuments.holdsInvoices();
      await expect(sut.execute(pay(instalmentId, 1n))).rejects.toThrow(
        SalesInvoiceNotFound,
      );
    });

    it('refuses an obligation the invoice’s agreement lacks', async () => {
      const { sut } = await makeInvoiceSut();

      await expect(sut.execute(pay('not-an-obligation', 1n))).rejects.toThrow(
        InvoiceObligationNotFound,
      );
    });

    it('reads the invoices once, whatever the rows name', async () => {
      const { sut, salesDocuments, agreement } = await makeInvoiceSut();
      const [first, second] = agreement.obligations();

      await sut.execute(
        allocate(
          [first, second].map((obligation) => ({
            source: INVOICE_10800_SOURCE,
            obligationId: obligation.id.asString(),
            amount: 1n,
          })),
          { detailCode: '02/5/700' },
        ),
      );

      expect(salesDocuments.invoicesAsked).toEqual([['inv-10800']]);
    });
  });

  describe('to an opening obligation', () => {
    const OPENING: ObligationSource = {
      document: 'opening',
      reference: CUSTOMER_CODE,
    };

    /** Version 2: receipt 520 to sales, then 4,000,000 owed from before. */
    async function owingSut() {
      const made = await makeSut();
      const account = owingFromBefore(
        allocatedToSales(CustomerAccount.opened(CUSTOMER_CODE), 'rcp-520-1'),
        { amount: 4_000_000n, dueDate: '2027-01-05' },
      );
      made.accounts.holds(account);
      return { ...made, openingId: account.openingObligations()[0].id };
    }

    const to = (obligationId: string, amount: bigint) =>
      allocate([{ source: OPENING, obligationId, amount }], {
        expectedVersion: 2,
      });

    it('allocates to it from its own account, named «تعهد اولیه»', async () => {
      const { sut, accounts, openingId } = await owingSut();

      await sut.execute(to(openingId, 1_000_000n));

      const stored = await accounts.find(CUSTOMER_CODE);
      expect(
        stored?.settledOn({ source: OPENING, obligationId: openingId }),
      ).toBe(1_000_000n);
      const [event] = accounts.dispatched as ReceiptAllocated[];
      expect(event.allocations).toEqual([
        {
          source: OPENING,
          documentNumber: null,
          title: 'تعهد اولیه',
          amount: '1000000',
        },
      ]);
    });

    it('refuses one the account does not hold', async () => {
      const { sut } = await owingSut();

      await expect(sut.execute(to('nothing', 1n))).rejects.toThrow(
        OpeningObligationNotFound,
      );
    });
  });
});
