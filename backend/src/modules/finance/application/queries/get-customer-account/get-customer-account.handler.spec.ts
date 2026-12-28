import { CustomerAccountNotFound } from '@finance/application/exceptions';
import {
  accountSettling,
  allocatedToSales,
  bounced,
  cheque,
  CUSTOMER_CODE,
  CUSTOMER_NAME,
  deposit,
  owingFromBefore,
  prepaymentOf,
  PROFORMA_SOURCE,
  standingAt,
} from '@finance/application/support/account-fixtures';
import { accountPaying } from '@finance/application/support/agreement-change-fixtures';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
} from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryInvoiceAgreementRepository } from '@finance/application/support/in-memory-invoice-agreement-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import {
  INVOICE_10800,
  INVOICE_10800_SOURCE,
  INVOICE_CUSTOMER,
  invoiceWithTerms,
  invoiceWithTermsRemoved,
} from '@finance/application/support/invoice-fixtures';
import {
  convertedProforma,
  INVOICE_10347,
} from '@finance/application/support/return-fixtures';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { Receipt } from '@finance/domain/value/receipt';
import { SettledObligations } from '@finance/domain/value/settled-obligations';

import { ReceiptReading } from '../customer-account.read-model';
import { GetCustomerAccountHandler } from './get-customer-account.handler';
import { GetCustomerAccountQuery } from './get-customer-account.query';

const APPROVED_AT = new Date('2026-12-03T06:30:00.000Z');
const LATER = new Date('2026-12-16T06:30:00.000Z');
const YASHAR = { userId: 'u', name: 'یاشار' };

async function makeSut(record = approvedWithBrdTerms(APPROVED_AT)) {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(CONVERSION_PROFORMA);
  const statuses = new InMemoryProformaStatusRepository();
  await statuses.save(record);
  const accounts = new InMemoryCustomerAccountRepository();
  const agreements = new InMemoryInvoiceAgreementRepository();
  const sut = new GetCustomerAccountHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    accounts,
    accounts,
    statuses,
    agreements,
    statuses,
    accounts,
    new FixedClock(new Date('2026-12-31T06:30:00.000Z')),
  );
  return {
    sut,
    salesDocuments,
    accounts,
    agreements,
    record,
    prepayment: prepaymentOf(record),
  };
}

const read = (code = CUSTOMER_CODE) => new GetCustomerAccountQuery(code);

async function settledSut() {
  const made = await makeSut();
  made.salesDocuments.receives(
    deposit('520', 30_000_000n),
    deposit('513', 4_305_000n, {
      date: CalendarDate.fromString('2026-12-10'),
    }),
    cheque('520', '771', 5_000_000n),
    deposit('530', 1_000_000n, {
      date: CalendarDate.fromString('2026-12-15'),
    }),
  );
  // Cheque 771 stays pending.
  const account = allocatedToSales(
    accountSettling(made.prepayment, 13_000_000n, APPROVED_AT),
    'rcp-530-1',
  );
  account.moveToCredit(
    3,
    'rcp-520-1',
    deposit('520', 30_000_000n),
    2_000_000n,
    {
      by: YASHAR,
      at: LATER,
      customerName: null,
    },
  );
  account.setAsideReceipt(
    4,
    'rcp-513-1',
    deposit('513', 4_305_000n),
    'تعدیل مس',
    { by: YASHAR, at: LATER, customerName: null },
  );
  account.releaseEvents();
  made.accounts.holds(account);
  return { ...made, account };
}

function whatMayBeDone(receipt: ReceiptReading) {
  return {
    canAllocate: receipt.canAllocate,
    canMoveToCredit: receipt.canMoveToCredit,
    canReturnToUnpaid: receipt.canReturnToUnpaid,
    canAwaitCollection: receipt.canAwaitCollection,
  };
}

describe('GetCustomerAccountHandler', () => {
  it('refuses a detail code finance does not know', async () => {
    const { sut } = await makeSut();

    await expect(sut.execute(read('09/9/999'))).rejects.toThrow(
      CustomerAccountNotFound,
    );
  });

  describe('of a customer known by receipts alone', () => {
    const OTHER = { detailCode: '02/5/620', name: 'دیگری' };
    const RECEIPT = deposit('520', 30_000_000n, { customer: OTHER });

    it('does not find one whose only receipt is pending', async () => {
      const { sut, salesDocuments } = await makeSut();
      salesDocuments.receives(RECEIPT);

      await expect(sut.execute(read(OTHER.detailCode))).rejects.toThrow(
        CustomerAccountNotFound,
      );
    });

    it('does not find one whose only receipt is set aside, though it has a record', async () => {
      const { sut, salesDocuments, accounts } = await makeSut();
      salesDocuments.receives(RECEIPT);
      const account = CustomerAccount.opened(OTHER.detailCode);
      account.setAsideReceipt(0, RECEIPT.reference, RECEIPT, 'تعدیل مس', {
        by: YASHAR,
        at: LATER,
        customerName: OTHER.name,
      });
      account.releaseEvents();
      accounts.holds(account);

      await expect(sut.execute(read(OTHER.detailCode))).rejects.toThrow(
        CustomerAccountNotFound,
      );
    });

    it('finds one with a receipt allocated to sales', async () => {
      const { sut, salesDocuments, accounts } = await makeSut();
      salesDocuments.receives(RECEIPT);
      accounts.holds(
        allocatedToSales(
          CustomerAccount.opened(OTHER.detailCode),
          RECEIPT.reference,
        ),
      );

      const page = await sut.execute(read(OTHER.detailCode));

      expect(page).toMatchObject({ name: 'دیگری', unallocated: 30_000_000n });
    });

    it('takes one moved by Nosa to it as pending, and keeps it where it was used', async () => {
      const { sut, salesDocuments, accounts, prepayment } = await makeSut();
      salesDocuments.receives(RECEIPT);
      accounts.holds(accountSettling(prepayment, 13_000_000n, APPROVED_AT));

      const page = await sut.execute(read());

      expect(page.receipts.map((receipt) => receipt.reference)).toEqual([
        RECEIPT.reference,
      ]);
      await expect(sut.execute(read(OTHER.detailCode))).rejects.toThrow(
        CustomerAccountNotFound,
      );
    });
  });

  it('reads an account with an opening credit alone, named by nothing', async () => {
    const { sut, accounts } = await makeSut();
    const account = CustomerAccount.opened('02/9/900');
    account.setOpeningCredit(0, 1000n, 'مانده', {
      by: YASHAR,
      at: LATER,
      customerName: null,
    });
    account.releaseEvents();
    accounts.holds(account);

    const page = await sut.execute(read('02/9/900'));

    expect(page).toMatchObject({
      detailCode: '02/9/900',
      name: null,
      version: 1,
      receipts: [],
      returns: [],
    });
  });

  it('reads a customer known by a pro-forma alone: version 0, its firm obligations owed whole', async () => {
    const { sut, prepayment } = await makeSut();

    const page = await sut.execute(read());

    expect(page).toEqual({
      detailCode: CUSTOMER_CODE,
      name: CUSTOMER_NAME,
      version: 0,
      openingCredit: 0n,
      creditBalance: 0n,
      unallocated: 0n,
      firmOutstanding: prepayment.amount,
      flags: [],
      receipts: [],
      returns: [],
      obligations: [
        {
          proformaReference: 'ref-1',
          proformaNumber: '1405090801',
          invoiceReference: null,
          invoiceNumber: null,
          opening: false,
          openingDueDate: null,
          obligationId: prepayment.id.asString(),
          title: 'پیش‌پرداخت',
          amount: prepayment.amount,
          dueDate: prepayment.dueDate,
          methods: prepayment.methods,
          settled: 0n,
          released: 0n,
          stillOwed: prepayment.amount,
        },
      ],
      // The forecasts too: the statement's own tests say how.
      statement: expect.objectContaining({
        invoicesWithoutTerms: { count: 0, amount: 0n },
      }) as unknown,
      settlements: [],
      history: [],
    });
  });

  describe('with receipts and settlements', () => {
    it('reads the totals, and the receipts by date, voucher (highest first) and cheque number', async () => {
      const { sut, prepayment } = await settledSut();

      const page = await sut.execute(read());

      expect(page.version).toBe(5);
      expect(page.creditBalance).toBe(2_000_000n);
      expect(page.unallocated).toBe(15_000_000n + 1_000_000n);
      expect(page.firmOutstanding).toBe(prepayment.amount - 13_000_000n);
      expect(page.flags).toEqual(['unallocated-receipt']);
      expect(page.receipts.map((receipt) => receipt.reference)).toEqual([
        'rcp-530-1',
        'rcp-520-1',
      ]);
    });

    it('reads what each receipt is used for and what may be done with it', async () => {
      const { sut } = await settledSut();

      const page = await sut.execute(read());
      const byReference = new Map(
        page.receipts.map((receipt) => [receipt.reference, receipt]),
      );

      expect(byReference.get('rcp-520-1')).toEqual({
        reference: 'rcp-520-1',
        kind: 'cash',
        inNosa: true,
        date: CalendarDate.fromString('2026-12-15'),
        voucherNumber: '520',
        description: 'واریز به ملی 6007',
        cheque: null,
        amount: 30_000_000n,
        allocated: 13_000_000n,
        toCredit: 2_000_000n,
        unallocated: 15_000_000n,
        flags: [],
        canAllocate: true,
        canMoveToCredit: true,
        canReturnToUnpaid: false,
        canAwaitCollection: false,
      });
      expect(byReference.get('rcp-530-1')).toMatchObject({
        canAllocate: true,
        canMoveToCredit: true,
        canReturnToUnpaid: false,
        canAwaitCollection: false,
      });
    });

    it('names neither the pending cheque nor the receipt set aside anywhere, and asks for neither again', async () => {
      const { sut, salesDocuments } = await settledSut();
      const byReferences = jest.spyOn(salesDocuments, 'receiptsByReferences');

      const page = await sut.execute(read());

      const shown = JSON.stringify(page, (_, value: unknown) =>
        typeof value === 'bigint' ? String(value) : value,
      );
      expect(shown).toContain('rcp-520-1');
      expect(shown).not.toContain('chq-520-771');
      expect(shown).not.toContain('rcp-513-1');
      expect(byReferences).not.toHaveBeenCalled();
    });

    it('leaves what the treasurer decided out of the history, a bring-back from before triage too', async () => {
      const { sut, accounts, account } = await settledSut();
      accounts.holds(
        CustomerAccount.fromPersistence({
          detailCode: CUSTOMER_CODE,
          openingCredit: 0n,
          version: 6,
          settlements: account.settlements(),
          triageDecisions: account.triageDecisions(),
          chequeWaits: [],
          entries: [
            ...account.entries(),
            { ...account.entries().at(-1)!, action: 'bring-back', version: 6 },
          ],
        }),
      );

      const page = await sut.execute(read());

      expect(page.version).toBe(6);
      expect(page.history.map((entry) => entry.action)).toEqual([
        'move-to-credit',
        'allocate',
      ]);
    });

    it('reads the obligations with what is settled, and the settlements and history newest first', async () => {
      const { sut, prepayment } = await settledSut();

      const page = await sut.execute(read());

      expect(page.obligations[0]).toMatchObject({
        obligationId: prepayment.id.asString(),
        settled: 13_000_000n,
        released: 0n,
        stillOwed: prepayment.amount - 13_000_000n,
      });
      const receipt520 = {
        reference: 'rcp-520-1',
        label: 'دریافت سند 520',
        description: 'واریز به ملی 6007',
        inNosa: true,
      };
      const prepaymentRef = {
        proformaReference: 'ref-1',
        proformaNumber: '1405090801',
        invoiceReference: null,
        invoiceNumber: null,
        opening: false,
        openingDueDate: null,
        obligationId: prepayment.id.asString(),
        title: 'پیش‌پرداخت',
      };
      expect(page.settlements.map(({ id: _id, ...rest }) => rest)).toEqual([
        {
          kind: 'credit-move',
          amount: 2_000_000n,
          at: LATER,
          by: 'یاشار',
          receipt: receipt520,
          obligation: null,
          salesReturn: null,
        },
        {
          kind: 'allocation',
          amount: 13_000_000n,
          at: APPROVED_AT,
          by: 'یاشار',
          receipt: receipt520,
          obligation: prepaymentRef,
          salesReturn: null,
        },
      ]);
      expect(page.history.map((entry) => entry.action)).toEqual([
        'move-to-credit',
        'allocate',
      ]);
      expect(page.history[0]).toEqual({
        action: 'move-to-credit',
        by: 'یاشار',
        at: LATER,
        reason: null,
        amount: 2_000_000n,
        receipt: receipt520,
        obligation: null,
        salesReturn: null,
        proforma: null,
      });
    });
  });

  it('lists a used receipt the sales data no longer holds last, flagged, nothing to be done but undo', async () => {
    const { sut, salesDocuments, accounts, prepayment } = await makeSut();
    salesDocuments.receives(deposit('530', 1_000_000n));
    accounts.holds(
      allocatedToSales(
        accountSettling(prepayment, 13_000_000n, APPROVED_AT),
        'rcp-530-1',
      ),
    );

    const page = await sut.execute(read());

    expect(page.receipts.map((receipt) => receipt.reference)).toEqual([
      'rcp-530-1',
      'rcp-520-1',
    ]);
    expect(page.receipts[1]).toEqual({
      reference: 'rcp-520-1',
      kind: null,
      inNosa: false,
      date: null,
      voucherNumber: null,
      description: null,
      cheque: null,
      amount: null,
      allocated: 13_000_000n,
      toCredit: 0n,
      unallocated: 0n,
      flags: ['receipt-mismatch'],
      canAllocate: false,
      canMoveToCredit: false,
      canReturnToUnpaid: false,
      canAwaitCollection: false,
    });
    expect(page.flags).toEqual(['unallocated-receipt', 'receipt-mismatch']);
  });

  it('shows a used receipt moved to another customer with its live data, flagged and closed to new use', async () => {
    const { sut, salesDocuments, accounts, prepayment } = await makeSut();
    salesDocuments.receives(
      deposit('520', 30_000_000n, {
        customer: { detailCode: '02/5/620', name: 'دیگری' },
      }),
    );
    accounts.holds(accountSettling(prepayment, 13_000_000n, APPROVED_AT));

    const page = await sut.execute(read());
    const [receipt] = page.receipts;

    expect(receipt).toMatchObject({
      reference: 'rcp-520-1',
      inNosa: true,
      amount: 30_000_000n,
      unallocated: 0n,
      flags: ['receipt-mismatch'],
      canAllocate: false,
    });
  });

  it('lists an obligation this account settled on a pro-forma now another customer’s, flagging both accounts', async () => {
    const { sut, salesDocuments, accounts, prepayment } = await makeSut();
    salesDocuments.receives(
      deposit('520', 30_000_000n, {
        customer: { detailCode: '02/5/620', name: 'دیگری' },
      }),
    );
    accounts.holds(
      accountSettling(prepayment, 13_000_000n, APPROVED_AT, '02/5/620'),
    );

    const settling = await sut.execute(read('02/5/620'));
    const owner = await sut.execute(read());

    expect(
      settling.obligations.map((each) => [each.obligationId, each.settled]),
    ).toEqual([[prepayment.id.asString(), 13_000_000n]]);
    expect(settling.firmOutstanding).toBe(0n);
    expect(settling.flags).toContain('customer-mismatch');
    expect(owner.flags).toContain('customer-mismatch');
    expect(owner.obligations[0].stillOwed).toBe(
      prepayment.amount - 13_000_000n,
    );
  });

  describe('with a cheque (area 5)', () => {
    const RECEIVED = cheque('530', '594227', 8_000_000n);

    /** The page's one receipt: the cheque as `held` now, 5,000,000 of it allocated before, awaiting `awaited` when given. */
    async function chequeRead(held: Receipt, awaited: Receipt | null = null) {
      const { sut, salesDocuments, accounts, prepayment } = await makeSut();
      salesDocuments.receives(held);
      const account = accountSettling(
        prepayment,
        5_000_000n,
        APPROVED_AT,
        CUSTOMER_CODE,
        PROFORMA_SOURCE,
        RECEIVED,
      );
      if (awaited !== null) {
        account.awaitCheque(2, RECEIVED.reference, awaited, 'دلیل', {
          by: YASHAR,
          at: LATER,
          customerName: null,
        });
      }
      accounts.holds(account);
      const page = await sut.execute(read());
      const [receipt] = page.receipts;
      return { page, receipt };
    }

    const NOTHING = {
      canAllocate: false,
      canMoveToCredit: false,
      canReturnToUnpaid: false,
      canAwaitCollection: false,
    };

    it('offers both decisions on a bounced cheque in use, and nothing more to take from it', async () => {
      const { page, receipt } = await chequeRead(bounced(RECEIVED));

      expect(receipt.cheque?.standing.state).toBe('bounced');
      expect([receipt.allocated, receipt.unallocated]).toEqual([
        5_000_000n,
        0n,
      ]);
      expect(receipt.flags).toEqual(['bounced-cheque']);
      expect(whatMayBeDone(receipt)).toEqual({
        ...NOTHING,
        canReturnToUnpaid: true,
        canAwaitCollection: true,
      });
      expect(page.flags).toEqual(['bounced-cheque']);
      expect(page.unallocated).toBe(0n);
    });

    it('offers only the return while it awaits collection', async () => {
      const held = bounced(RECEIVED);

      const { page, receipt } = await chequeRead(held, held);

      expect(receipt.flags).toEqual(['bounced-cheque-awaiting']);
      expect(whatMayBeDone(receipt)).toEqual({
        ...NOTHING,
        canReturnToUnpaid: true,
      });
      expect(page.flags).toEqual(['bounced-cheque-awaiting']);
      expect(page.history[0].action).toBe('await-cheque');
    });

    it('asks again when an awaited cheque bounces once more', async () => {
      const { receipt } = await chequeRead(
        bounced(RECEIVED, 'mv-7'),
        bounced(RECEIVED, 'mv-3'),
      );

      expect(receipt.flags).toEqual(['bounced-cheque']);
      expect(receipt.canAwaitCollection).toBe(true);
    });

    it('is an ordinary receipt when no bounce is in force', async () => {
      const { page, receipt } = await chequeRead(
        standingAt(RECEIVED, { state: 'cashed', bounce: null }),
      );

      expect(receipt.unallocated).toBe(3_000_000n);
      expect(receipt.flags).toEqual([]);
      expect(whatMayBeDone(receipt)).toEqual({
        ...NOTHING,
        canAllocate: true,
        canMoveToCredit: true,
      });
      expect(page.flags).toEqual(['unallocated-receipt']);
    });

    it('offers no decision on a bounced cheque nothing is used of', async () => {
      const { sut, salesDocuments, accounts } = await makeSut();
      salesDocuments.receives(bounced(RECEIVED));
      accounts.holds(
        allocatedToSales(
          CustomerAccount.opened(CUSTOMER_CODE),
          RECEIVED.reference,
        ),
      );

      const page = await sut.execute(read());

      expect(page.receipts[0].flags).toEqual([]);
      expect(whatMayBeDone(page.receipts[0])).toEqual(NOTHING);
    });

    it('offers no decision on a bounced cheque that is now another customer’s', async () => {
      const { receipt } = await chequeRead({
        ...bounced(RECEIVED),
        customer: { detailCode: '02/5/620', name: 'دیگری' },
      });

      expect(receipt.flags).toEqual(['receipt-mismatch']);
      expect(whatMayBeDone(receipt)).toEqual(NOTHING);
    });
  });

  describe('of a customer only an invoice without terms names (area 3b)', () => {
    const PANAHANDEH = INVOICE_CUSTOMER.detailCode;

    it('opens empty, with the invoice’s name for the customer', async () => {
      const { sut, salesDocuments } = await makeSut();
      salesDocuments.leavesUnlinked(INVOICE_10800);

      const page = await sut.execute(read(PANAHANDEH));

      expect(page).toMatchObject({
        detailCode: PANAHANDEH,
        name: 'پناهنده',
        version: 0,
        firmOutstanding: 0n,
        creditBalance: 0n,
        flags: [],
        receipts: [],
        obligations: [],
        settlements: [],
        history: [],
      });
      expect(page.statement.invoicesWithoutTerms).toEqual({
        count: 1,
        amount: 50_000_000n,
      });
    });

    it.each([
      ['wholly linked', { amount: 0n }],
      [
        'dated before the start date',
        { date: CalendarDate.fromString('2026-10-22') },
      ],
    ])('is not found by an invoice %s', async (_, facts) => {
      const { sut, salesDocuments } = await makeSut();
      salesDocuments.leavesUnlinked({ ...INVOICE_10800, ...facts });

      await expect(sut.execute(read(PANAHANDEH))).rejects.toThrow(
        CustomerAccountNotFound,
      );
    });

    it('reads that customer’s invoices once, never everyone’s', async () => {
      const { sut, salesDocuments, accounts } = await makeSut();
      salesDocuments.leavesUnlinked(INVOICE_10800);
      accounts.holds(CustomerAccount.opened(PANAHANDEH));

      await sut.execute(read(PANAHANDEH));

      expect(salesDocuments.unlinkedReadsOfCustomer).toBe(1);
      expect(salesDocuments.unlinkedReads).toBe(0);
    });
  });

  describe('with invoices of the customer’s own terms (area 3b)', () => {
    const PANAHANDEH = INVOICE_CUSTOMER.detailCode;

    /** Invoice 10800's agreement with 5,000,000 of its first instalment paid by `detailCode`. */
    async function paidInvoiceSut(detailCode = PANAHANDEH) {
      const made = await makeSut();
      const agreement = invoiceWithTerms();
      made.agreements.holds(agreement);
      made.salesDocuments.holdsInvoices(INVOICE_10800);
      const account = accountSettling(
        agreement.obligations()[0],
        5_000_000n,
        LATER,
        detailCode,
        INVOICE_10800_SOURCE,
      );
      made.accounts.holds(account);
      return { ...made, agreement, account };
    }

    it('finds a customer known only through one, owing its obligations', async () => {
      const { sut, agreements, salesDocuments } = await makeSut();
      const agreement = invoiceWithTerms();
      agreements.holds(agreement);
      salesDocuments.holdsInvoices(INVOICE_10800);

      const page = await sut.execute(read(PANAHANDEH));

      expect(page).toMatchObject({
        name: 'پناهنده',
        firmOutstanding: 50_000_000n,
        flags: [],
      });
      expect(page.obligations).toEqual([
        {
          proformaReference: null,
          proformaNumber: null,
          invoiceReference: 'inv-10800',
          invoiceNumber: '10800',
          opening: false,
          openingDueDate: null,
          obligationId: agreement.obligations()[0].id.asString(),
          title: 'قسط 1 فاکتور 10800',
          amount: 20_000_000n,
          dueDate: CalendarDate.fromString('2026-12-24'),
          methods: ['cash'],
          settled: 0n,
          released: 0n,
          stillOwed: 20_000_000n,
        },
        expect.objectContaining({
          title: 'قسط 2 فاکتور 10800',
          amount: 30_000_000n,
          dueDate: CalendarDate.fromString('2027-02-22'),
        }),
      ]);
    });

    it('does not find the customer of an invoice whose terms were removed and that is wholly linked since', async () => {
      const { sut, agreements, salesDocuments } = await makeSut();
      agreements.holds(invoiceWithTermsRemoved());
      salesDocuments.holdsInvoices(INVOICE_10800);

      await expect(sut.execute(read(PANAHANDEH))).rejects.toThrow(
        CustomerAccountNotFound,
      );
    });

    it('orders them with the pro-formas’ by due date, then number', async () => {
      const { sut, agreements, salesDocuments } = await makeSut();
      const customer = CONVERSION_PROFORMA.customer;
      // The prepayment is due 1405/09/15 (2026-12-06), three days after approval.
      const early = {
        ...INVOICE_10800,
        customer,
        date: CalendarDate.fromString('2026-12-06'),
      };
      agreements.holds(invoiceWithTerms(early));
      salesDocuments.holdsInvoices(early);

      const page = await sut.execute(read());

      expect(page.obligations.map((each) => each.title)).toEqual([
        'قسط 1 فاکتور 10800',
        'پیش‌پرداخت',
        'قسط 2 فاکتور 10800',
      ]);
    });

    it('counts what is paid of them, and names them in the settlements and the history', async () => {
      const { sut } = await paidInvoiceSut();

      const page = await sut.execute(read(PANAHANDEH));

      expect(page.firmOutstanding).toBe(45_000_000n);
      expect(page.obligations[0]).toMatchObject({
        settled: 5_000_000n,
        released: 0n,
        stillOwed: 15_000_000n,
      });
      const named = {
        proformaReference: null,
        invoiceNumber: '10800',
        opening: false,
        openingDueDate: null,
        title: 'قسط 1 فاکتور 10800',
      };
      expect(page.settlements[0].obligation).toMatchObject(named);
      expect(page.history[0].obligation).toMatchObject(named);
    });

    it('keeps the paid obligation of an invoice gone from the sales data, titled by its reference', async () => {
      const { sut, salesDocuments } = await paidInvoiceSut();
      salesDocuments.holdsInvoices();

      const page = await sut.execute(read(PANAHANDEH));

      expect(page.obligations).toEqual([
        expect.objectContaining({
          invoiceReference: 'inv-10800',
          invoiceNumber: null,
          opening: false,
          openingDueDate: null,
          title: 'قسط 1 فاکتور inv-10800',
          stillOwed: 15_000_000n,
        }),
      ]);
      expect(page.flags).toContain('customer-mismatch');
    });

    it('reads no invoice when none has terms and the account names none', async () => {
      const { sut, salesDocuments } = await settledSut();

      await sut.execute(read());

      expect(salesDocuments.invoicesAsked).toEqual([]);
    });

    it('reads the invoices once when only the account’s history names one', async () => {
      const { sut, salesDocuments, account, accounts, agreements } =
        await paidInvoiceSut();
      const [allocation] = account.activeSettlements();
      account.undoSettlement(
        2,
        'allocation',
        allocation.id,
        'اشتباه ثبت شد',
        { by: YASHAR, at: LATER, customerName: null },
        {
          receipt: (reference) => ({
            reference,
            label: reference,
            description: null,
          }),
          obligation: ({ source }) => ({
            source,
            documentNumber: null,
            title: '',
          }),
        },
      );
      accounts.holds(account);
      const agreement = (await agreements.find('inv-10800'))!;
      agreement.removeTerms(1, 'اشتباه ثبت شد', {
        invoice: INVOICE_10800,
        by: YASHAR,
        at: LATER,
        settled: SettledObligations.none(),
        returnDecided: false,
      });
      await agreements.save(agreement);

      const page = await sut.execute(read(PANAHANDEH));

      expect(salesDocuments.invoicesAsked).toEqual([['inv-10800']]);
      expect(page.obligations).toEqual([]);
      expect(page.history[0].obligation).toMatchObject({
        invoiceNumber: '10800',
        opening: false,
        openingDueDate: null,
        title: 'قسط 1 فاکتور 10800',
      });
    });
  });
});

describe('GetCustomerAccountHandler after a paid pro-forma is closed (area 7b)', () => {
  it('shows the release apart from what was paid, nothing still owed, and names the pro-forma in the history', async () => {
    const { sut, accounts, salesDocuments, record, prepayment } =
      await makeSut();
    salesDocuments.receives(deposit('520', 20_000_000n));
    const account = accountPaying(record, APPROVED_AT);
    const ending = record.endingBy('close', {
      linked: [],
      settled: SettledObligations.of(account.activeObligationSettlements()),
      detailCode: CUSTOMER_CODE,
      bouncedReceipts: new Set(),
    });
    account.freeProforma(
      'ref-1',
      ending,
      'تحویل کامل',
      { by: YASHAR, at: LATER, customerName: null },
      '1405090801',
    );
    accounts.holds(account);

    const closed = await sut.execute(read());
    account.undoReleases(
      'ref-1',
      'ادامه سفارش',
      { by: YASHAR, at: LATER, customerName: null },
      '1405090801',
    );
    accounts.holds(account);
    const reopened = await sut.execute(read());

    expect(closed.obligations).toEqual([
      expect.objectContaining({
        obligationId: prepayment.id.asString(),
        settled: 0n,
        released: 30_000_000n,
        stillOwed: 0n,
      }),
    ]);
    expect(closed.firmOutstanding).toBe(0n);
    expect(closed.creditBalance).toBe(20_000_000n);
    const named = { reference: 'ref-1', number: '1405090801' };
    expect(
      closed.history
        .slice(0, 4)
        .map(({ action, amount, obligation, proforma }) => [
          action,
          amount,
          obligation?.title ?? null,
          proforma,
        ]),
    ).toEqual([
      ['free-proforma', 30_000_000n, 'پیش‌پرداخت', named],
      ['move-to-credit', 20_000_000n, null, null],
      ['undo-allocation', 20_000_000n, 'پیش‌پرداخت', null],
      ['free-proforma', 20_000_000n, null, named],
    ]);
    expect(reopened.obligations[0]).toMatchObject({
      released: 0n,
      stillOwed: 30_000_000n,
    });
    expect(reopened.history[0]).toMatchObject({
      action: 'undo-release',
      amount: 30_000_000n,
      proforma: named,
    });
  });
});

/** Design §5.2's example: invoice 10347 converted, 13,000,000 of the prepayment paid, 7,000,000 moved to credit. */
async function exampleSut() {
  const record = convertedProforma(APPROVED_AT);
  const made = await makeSut(record);
  made.salesDocuments.links(INVOICE_10347);
  const receipt = deposit('520', 20_000_000n);
  made.salesDocuments.receives(receipt);
  const account = accountSettling(
    made.prepayment,
    13_000_000n,
    APPROVED_AT,
    CUSTOMER_CODE,
    undefined,
    receipt,
  );
  account.moveToCredit(2, receipt.reference, receipt, 7_000_000n, {
    by: YASHAR,
    at: LATER,
    customerName: null,
  });
  account.releaseEvents();
  made.accounts.holds(account);
  return made;
}

describe('GetCustomerAccountHandler: the statement (area 8)', () => {
  const OTHER = { detailCode: '02/5/620', name: 'دیگری' };
  const NO_TOTALS = {
    amount: 0n,
    settled: 0n,
    released: 0n,
    stillOwed: 0n,
    overdue: 0n,
  };

  it('reads every active obligation, firm and forecast, with its state and the totals', async () => {
    const { sut } = await exampleSut();

    const page = await sut.execute(read());

    expect(
      page.statement.rows.map((row) => [
        row.title,
        row.kind,
        row.dueDate.asString(),
        row.amount,
        row.settled,
        row.stillOwed,
        row.state,
        row.counted,
      ]),
    ).toEqual([
      [
        'پیش‌پرداخت',
        'firm',
        '2026-12-06',
        30_000_000n,
        13_000_000n,
        17_000_000n,
        'overdue',
        true,
      ],
      ...[
        ['قسط 1 فاکتور 10347', 'firm', '2027-01-22', 7_000_000n],
        ['قسط 1', 'forecast', '2027-01-25', 28_000_000n],
        ['قسط 2 فاکتور 10347', 'firm', '2027-02-21', 7_000_000n],
        ['قسط 2', 'forecast', '2027-02-24', 28_000_000n],
      ].map((row) => [...row, 0n, row[3], 'open', true]),
    ]);
    expect(page.statement.firm).toEqual({
      amount: 44_000_000n,
      settled: 13_000_000n,
      released: 0n,
      stillOwed: 31_000_000n,
      overdue: 17_000_000n,
    });
    expect(page.statement.forecast).toEqual({
      ...NO_TOTALS,
      amount: 56_000_000n,
      stillOwed: 56_000_000n,
    });
    expect(page.creditBalance).toBe(7_000_000n);
    expect(page.statement.firm.stillOwed).toBe(page.firmOutstanding);
  });

  it('leaves the firm obligations as they were, no forecast among them', async () => {
    const { sut } = await exampleSut();

    const page = await sut.execute(read());

    expect(page.obligations.map((each) => each.title)).toEqual([
      'پیش‌پرداخت',
      'قسط 1 فاکتور 10347',
      'قسط 2 فاکتور 10347',
    ]);
    expect(page.obligations[0]).not.toHaveProperty('state');
  });

  it('orders invoices with pro-formas, by due date, then number', async () => {
    const { sut, agreements, salesDocuments, prepayment } = await makeSut();
    const early = {
      ...INVOICE_10800,
      customer: CONVERSION_PROFORMA.customer,
      date: prepayment.dueDate,
    };
    agreements.holds(invoiceWithTerms(early));
    salesDocuments.holdsInvoices(early);

    const { statement } = await sut.execute(read());

    expect(
      statement.rows.map((row) => [
        row.title,
        row.proformaNumber ?? row.invoiceNumber,
      ]),
    ).toEqual([
      ['قسط 1 فاکتور 10800', '10800'],
      ['پیش‌پرداخت', '1405090801'],
      ['قسط 1', '1405090801'],
      ['قسط 2 فاکتور 10800', '10800'],
      ['قسط 2', '1405090801'],
    ]);
  });

  it('shows, but counts in no total, what this account paid of another customer’s pro-forma', async () => {
    const { sut, accounts, prepayment } = await makeSut();
    accounts.holds(
      accountSettling(prepayment, 13_000_000n, APPROVED_AT, OTHER.detailCode),
    );

    const settling = await sut.execute(read(OTHER.detailCode));
    const owner = await sut.execute(read());

    expect(settling.statement.rows).toEqual([
      expect.objectContaining({
        title: 'پیش‌پرداخت',
        settled: 13_000_000n,
        counted: false,
      }),
    ]);
    expect(settling.statement.firm).toEqual(NO_TOTALS);
    expect(settling.firmOutstanding).toBe(0n);
    expect(owner.statement.rows.every((row) => row.counted)).toBe(true);
    expect(owner.statement.firm.stillOwed).toBe(17_000_000n);
    expect(owner.firmOutstanding).toBe(17_000_000n);
  });

  it('counts what it paid of a pro-forma gone from the sales data in no total', async () => {
    const { sut, salesDocuments } = await exampleSut();
    salesDocuments.answers();

    const { statement } = await sut.execute(read());

    expect(
      statement.rows.map((row) => [row.title, row.proformaNumber, row.counted]),
    ).toEqual([['پیش‌پرداخت', null, false]]);
    expect(statement.firm).toEqual(NO_TOTALS);
  });

  it('counts the invoices without terms apart: not one with terms in force, before the start or wholly linked', async () => {
    const { sut, agreements, salesDocuments } = await makeSut();
    const withoutTerms = {
      ...INVOICE_10800,
      reference: 'inv-10900',
      number: '10900',
      amount: 10_000_000n,
    };
    agreements.holds(invoiceWithTerms());
    salesDocuments.holdsInvoices(INVOICE_10800);
    salesDocuments.leavesUnlinked(
      INVOICE_10800,
      withoutTerms,
      { ...withoutTerms, reference: 'inv-10901', amount: 5_000_000n },
      { ...withoutTerms, reference: 'inv-10902', amount: 0n },
      {
        ...withoutTerms,
        reference: 'inv-10903',
        date: CalendarDate.fromString('2026-10-22'),
      },
    );

    const page = await sut.execute(read(INVOICE_CUSTOMER.detailCode));

    expect(page.statement.invoicesWithoutTerms).toEqual({
      count: 2,
      amount: 15_000_000n,
    });
    expect(page.statement.firm.stillOwed).toBe(50_000_000n);
  });

  it('shows what closing released apart: a converted invoice, nothing paid', async () => {
    const record = convertedProforma(APPROVED_AT);
    const { sut, accounts, salesDocuments } = await makeSut(record);
    salesDocuments.links(INVOICE_10347);
    const account = CustomerAccount.opened(CUSTOMER_CODE);
    const ending = record.endingBy('close', {
      linked: [INVOICE_10347],
      settled: SettledObligations.none(),
      detailCode: CUSTOMER_CODE,
      bouncedReceipts: new Set(),
    });
    account.freeProforma(
      'ref-1',
      ending,
      'تحویل کامل',
      { by: YASHAR, at: LATER, customerName: null },
      '1405090801',
    );
    accounts.holds(account);

    const page = await sut.execute(read());

    expect(page.statement.firm).toEqual({
      amount: 44_000_000n,
      settled: 0n,
      released: 24_000_000n,
      stillOwed: 20_000_000n,
      overdue: 6_000_000n,
    });
    expect(page.firmOutstanding).toBe(20_000_000n);
  });

  describe('of opening obligations', () => {
    const OLD = { detailCode: '02/9/900', name: 'سیم‌ساز' };
    const context = { by: YASHAR, at: LATER, customerName: null };
    const REF = {
      proformaReference: null,
      proformaNumber: null,
      invoiceReference: null,
      invoiceNumber: null,
      opening: true,
      title: 'تعهد اولیه',
    };

    /** Due 1405/11/16 and, recorded second, overdue 1405/09/15; 3,000,000 of the overdue one paid. */
    async function owingSut() {
      const made = await makeSut();
      made.salesDocuments.receives(
        deposit('520', 3_000_000n, { customer: OLD }),
      );
      const account = owingFromBefore(
        allocatedToSales(CustomerAccount.opened(OLD.detailCode), 'rcp-520-1'),
        { amount: 6_000_000n, dueDate: '2027-02-05' },
        { amount: 4_000_000n, dueDate: '2026-12-06' },
      );
      const [later, overdue] = account.openingObligations();
      account.allocate(
        2,
        'rcp-520-1',
        deposit('520', 3_000_000n, { customer: OLD }),
        [
          {
            amount: 3_000_000n,
            target: {
              found: 'obligation',
              obligation: account.openingTarget(overdue.id)!,
            },
          },
        ],
        context,
      );
      account.releaseEvents();
      made.accounts.holds(account);
      return { ...made, account, later, overdue };
    }

    it('shows each as a firm obligation and a counted statement row, by due date', async () => {
      const { sut, later, overdue } = await owingSut();

      const page = await sut.execute(read(OLD.detailCode));

      const first = {
        ...REF,
        openingDueDate: overdue.dueDate,
        obligationId: overdue.id,
        amount: 4_000_000n,
        dueDate: overdue.dueDate,
        methods: [],
        settled: 3_000_000n,
        released: 0n,
        stillOwed: 1_000_000n,
      };
      const second = {
        ...REF,
        openingDueDate: later.dueDate,
        obligationId: later.id,
        amount: 6_000_000n,
        dueDate: later.dueDate,
        methods: [],
        settled: 0n,
        released: 0n,
        stillOwed: 6_000_000n,
      };
      expect(page.obligations).toEqual([first, second]);
      expect(page.statement.rows).toEqual([
        { ...first, kind: 'firm', counted: true, state: 'overdue' },
        { ...second, kind: 'firm', counted: true, state: 'open' },
      ]);
      expect(page.statement.firm).toMatchObject({
        amount: 10_000_000n,
        stillOwed: 7_000_000n,
        overdue: 1_000_000n,
      });
      expect(page.firmOutstanding).toBe(7_000_000n);
    });

    it('raises no flag for what settled one, and names it in the settlements and the history', async () => {
      const { sut, overdue } = await owingSut();

      const page = await sut.execute(read(OLD.detailCode));

      const named = {
        ...REF,
        openingDueDate: overdue.dueDate,
        obligationId: overdue.id,
      };
      expect(page.flags).toEqual([]);
      expect(page.settlements[0].obligation).toEqual(named);
      expect(page.history[0]).toMatchObject({
        action: 'allocate',
        obligation: named,
      });
    });

    it('drops an undone one from the page, its history still naming it and its due date', async () => {
      const { sut, accounts, account, later } = await owingSut();
      account.undoOpeningObligation(3, later.id, 'اشتباه', context);
      account.releaseEvents();
      accounts.holds(account);

      const page = await sut.execute(read(OLD.detailCode));

      const named = {
        ...REF,
        openingDueDate: later.dueDate,
        obligationId: later.id,
      };
      expect(page.statement.rows).toHaveLength(1);
      expect(page.obligations).toHaveLength(1);
      expect(page.firmOutstanding).toBe(1_000_000n);
      expect(
        page.history.filter(
          (entry) => entry.obligation?.obligationId === later.id,
        ),
      ).toMatchObject([
        {
          action: 'undo-opening-obligation',
          amount: 6_000_000n,
          obligation: named,
        },
        { action: 'record-opening-obligation', obligation: named },
      ]);
    });
  });
});
