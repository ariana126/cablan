import { CustomerAccountNotFound } from '@finance/application/exceptions';
import {
  accountSettling,
  bounced,
  cheque,
  CUSTOMER_CODE,
  CUSTOMER_NAME,
  deposit,
  prepaymentOf,
  PROFORMA_SOURCE,
  standingAt,
} from '@finance/application/support/account-fixtures';
import { accountPaying } from '@finance/application/support/agreement-change-fixtures';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
} from '@finance/application/support/conversion-fixtures';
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
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { Receipt } from '@finance/domain/value/receipt';
import { SettledObligations } from '@finance/domain/value/settled-obligations';

import { ReceiptReading } from '../customer-account.read-model';
import { activeSettlementsOf } from '../list-customer-accounts/list-customer-accounts.handler';
import { GetCustomerAccountHandler } from './get-customer-account.handler';
import { GetCustomerAccountQuery } from './get-customer-account.query';

const APPROVED_AT = new Date('2026-12-03T06:30:00.000Z');
const LATER = new Date('2026-12-16T06:30:00.000Z');
const YASHAR = { userId: 'u', name: 'یاشار' };

async function makeSut() {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(CONVERSION_PROFORMA);
  const statuses = new InMemoryProformaStatusRepository();
  const record = approvedWithBrdTerms(APPROVED_AT);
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
  const account = accountSettling(made.prepayment, 13_000_000n, APPROVED_AT);
  account.moveToCredit(
    1,
    'rcp-520-1',
    deposit('520', 30_000_000n),
    2_000_000n,
    {
      by: YASHAR,
      at: LATER,
      customerName: null,
    },
  );
  account.setAside(2, 'rcp-513-1', deposit('513', 4_305_000n), 'تعدیل مس', {
    by: YASHAR,
    at: LATER,
    customerName: null,
  });
  account.releaseEvents();
  made.accounts.holds(account);
  return { ...made, account };
}

function whatMayBeDone(receipt: ReceiptReading) {
  return {
    canAllocate: receipt.canAllocate,
    canMoveToCredit: receipt.canMoveToCredit,
    canSetAside: receipt.canSetAside,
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

  it('reads an account with a record alone, named by nothing', async () => {
    const { sut, accounts } = await makeSut();
    accounts.holds(CustomerAccount.opened('02/9/900'));

    const page = await sut.execute(read('02/9/900'));

    expect(page).toMatchObject({
      detailCode: '02/9/900',
      name: null,
      version: 0,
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
      settlements: [],
      history: [],
    });
  });

  describe('with receipts and settlements', () => {
    it('reads the totals, and the receipts by date, voucher (highest first) and cheque number', async () => {
      const { sut, prepayment } = await settledSut();

      const page = await sut.execute(read());

      expect(page.version).toBe(3);
      expect(page.creditBalance).toBe(2_000_000n);
      expect(page.unallocated).toBe(15_000_000n + 5_000_000n + 1_000_000n);
      expect(page.firmOutstanding).toBe(prepayment.amount - 13_000_000n);
      expect(page.flags).toEqual(['unallocated-receipt']);
      expect(page.receipts.map((receipt) => receipt.reference)).toEqual([
        'rcp-530-1',
        'rcp-520-1',
        'chq-520-771',
        'rcp-513-1',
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
        setAside: null,
        flags: [],
        canAllocate: true,
        canMoveToCredit: true,
        canSetAside: false,
        canBringBack: false,
        canReturnToUnpaid: false,
        canAwaitCollection: false,
      });
      expect(byReference.get('rcp-513-1')).toMatchObject({
        unallocated: 0n,
        setAside: { by: 'یاشار', at: LATER, reason: 'تعدیل مس' },
        canAllocate: false,
        canMoveToCredit: false,
        canSetAside: false,
        canBringBack: true,
        canReturnToUnpaid: false,
        canAwaitCollection: false,
      });
      expect(byReference.get('rcp-530-1')).toMatchObject({
        canAllocate: true,
        canSetAside: true,
        canBringBack: false,
        canReturnToUnpaid: false,
        canAwaitCollection: false,
      });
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
        'set-aside',
        'move-to-credit',
        'allocate',
      ]);
      expect(page.history[0]).toEqual({
        action: 'set-aside',
        by: 'یاشار',
        at: LATER,
        reason: 'تعدیل مس',
        amount: null,
        receipt: {
          reference: 'rcp-513-1',
          label: 'دریافت سند 513',
          description: 'واریز به ملی 6007',
          inNosa: true,
        },
        obligation: null,
        salesReturn: null,
        proforma: null,
      });
    });
  });

  it('lists a used receipt the sales data no longer holds last, flagged, nothing to be done but undo', async () => {
    const { sut, salesDocuments, accounts, prepayment } = await makeSut();
    salesDocuments.receives(deposit('530', 1_000_000n));
    accounts.holds(accountSettling(prepayment, 13_000_000n, APPROVED_AT));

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
      setAside: null,
      flags: ['receipt-mismatch'],
      canAllocate: false,
      canMoveToCredit: false,
      canSetAside: false,
      canBringBack: false,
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
      canSetAside: false,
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
        account.awaitCheque(1, RECEIVED.reference, awaited, 'دلیل', {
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
      canSetAside: false,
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
      const { sut, salesDocuments } = await makeSut();
      salesDocuments.receives(bounced(RECEIVED));

      const page = await sut.execute(read());

      expect(page.receipts[0].flags).toEqual([]);
      expect(whatMayBeDone(page.receipts[0])).toEqual({
        ...NOTHING,
        canSetAside: true,
      });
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
      expect(salesDocuments.unlinkedReads).toBe(1);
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

    it('is not looked for when the customer is known already, by a record alone too', async () => {
      const { sut, salesDocuments, accounts } = await makeSut();
      salesDocuments.leavesUnlinked(INVOICE_10800);
      accounts.holds(CustomerAccount.opened(PANAHANDEH));

      await sut.execute(read());
      await sut.execute(read(PANAHANDEH));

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
        1,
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
      settled: SettledObligations.of(activeSettlementsOf(account)),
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
