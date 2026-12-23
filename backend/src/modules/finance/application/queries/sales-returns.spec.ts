import {
  accountSettling,
  bounced,
  cheque,
  CUSTOMER_CODE,
  CUSTOMER_NAME,
  deposit,
  PROFORMA_SOURCE,
} from '@finance/application/support/account-fixtures';
import { accountWriteSources } from '@finance/application/support/account-write-sources';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
} from '@finance/application/support/conversion-fixtures';
import {
  INVOICE_10800,
  INVOICE_10800_SOURCE,
  INVOICE_CUSTOMER,
  invoiceWithTerms,
} from '@finance/application/support/invoice-fixtures';
import {
  accountWithCreditOnlyReturn,
  accountWithReturnOnProformaPartOf10800,
  convertedProforma,
  decide,
  decidingAll,
  instalmentsOf,
  INVOICE_10347,
  RETURN_7790,
  RETURN_7811,
  rowsOn,
} from '@finance/application/support/return-fixtures';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { SalesInvoiceNotFound } from '@finance/domain/exceptions/sales-invoice-not-found.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { NOTHING_FREED } from '@finance/domain/value/proforma-ending';
import { ReturnDecisionRequest } from '@finance/domain/value/return-decision';
import { ReturnPart } from '@finance/domain/value/return-part';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';

import { GetCustomerAccountHandler } from './get-customer-account/get-customer-account.handler';
import { GetCustomerAccountQuery } from './get-customer-account/get-customer-account.query';
import { GetInvoiceHandler } from './get-invoice/get-invoice.handler';
import { GetInvoiceQuery } from './get-invoice/get-invoice.query';
import { GetProformaHandler } from './get-proforma/get-proforma.handler';
import { GetProformaQuery } from './get-proforma/get-proforma.query';
import { GetSalesPlanHandler } from './get-sales-plan/get-sales-plan.handler';
import { GetSalesPlanQuery } from './get-sales-plan/get-sales-plan.query';
import { ListCustomerAccountsHandler } from './list-customer-accounts/list-customer-accounts.handler';
import { ListInvoicesHandler } from './list-invoices/list-invoices.handler';
import { ListProformasHandler } from './list-proformas/list-proformas.handler';

// Area 7 across every list and page: return 7811 of invoice 10347 (area 3's
// pro-forma 1405090801, two instalments of 7,000,000 unpaid) and return 7790
// of invoice 10800, which has terms of its own (`return-fixtures.ts`).

const AT = new Date('2026-12-30T06:30:00.000Z');
const BY = { userId: 'u', name: 'یاشار' };
const OTHER = { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' };
const FORECAST = {
  amount: 20_000_000n,
  date: CalendarDate.fromString('2027-03-10'),
  expectedProformaVersion: 4,
};

/** Every query handler over one state: the pro-forma saved, invoice 10347 linked, `parts` held. */
async function makeSut(
  parts: ReturnPart[] = [RETURN_7811],
  record: ProformaStatus = convertedProforma(AT),
) {
  const fakes = accountWriteSources();
  const { salesDocuments, startDates, accounts, statuses, agreements, clock } =
    fakes;
  salesDocuments.links(INVOICE_10347);
  salesDocuments.holdsInvoices(INVOICE_10800, {
    reference: 'inv-10347',
    number: '10347',
    date: INVOICE_10347.date,
    customer: CONVERSION_PROFORMA.customer,
    amount: 0n,
    totalAmount: 20_000_000n,
  });
  salesDocuments.holdsReturns(...parts);
  await statuses.save(record);
  const page = new GetCustomerAccountHandler(
    salesDocuments,
    startDates,
    accounts,
    accounts,
    statuses,
    agreements,
    statuses,
    accounts,
    clock,
  );
  const proformaPage = new GetProformaHandler(
    salesDocuments,
    startDates,
    statuses,
    accounts,
    clock,
    accounts,
    statuses,
    statuses,
    new ImmediateUnitOfWork(),
  );
  const invoicePage = new GetInvoiceHandler(
    salesDocuments,
    startDates,
    agreements,
    accounts,
    statuses,
    statuses,
    accounts,
  );
  const plan = new GetSalesPlanHandler(
    salesDocuments,
    startDates,
    statuses,
    statuses,
    accounts,
    agreements,
    clock,
  );
  return {
    ...fakes,
    record,
    customers: new ListCustomerAccountsHandler(
      salesDocuments,
      startDates,
      accounts,
      statuses,
      agreements,
    ),
    proformas: new ListProformasHandler(
      salesDocuments,
      startDates,
      statuses,
      accounts,
      clock,
      statuses,
      accounts,
    ),
    invoices: new ListInvoicesHandler(
      salesDocuments,
      startDates,
      agreements,
      accounts,
      statuses,
      accounts,
    ),
    account: (code = CUSTOMER_CODE) =>
      page.execute(new GetCustomerAccountQuery(code)),
    proforma: () => proformaPage.execute(new GetProformaQuery('ref-1')),
    invoice: (reference = 'inv-10347') =>
      invoicePage.execute(new GetInvoiceQuery(reference)),
    plan: () =>
      plan.execute(
        new GetSalesPlanQuery(
          'month',
          CalendarDate.fromString('2026-11-22'),
          CalendarDate.fromString('2027-03-20'),
          null,
        ),
      ),
  };
}

/** The customer's account with 7811 decided as proposed. */
function decided(
  record: ProformaStatus,
  forecast: ReturnDecisionRequest['forecast'] = null,
): CustomerAccount {
  const account = CustomerAccount.opened(CUSTOMER_CODE);
  decide(account, RETURN_7811, record, decidingAll(record, forecast), AT);
  return account;
}

function proformaContext() {
  return {
    proforma: CONVERSION_PROFORMA,
    by: BY,
    at: AT,
    settled: SettledObligations.none(),
    invoicesWithDecidedReturns: null,
  };
}

describe('an undecided sales return', () => {
  it('reads alike on its customer’s, pro-forma’s and invoice’s page, with what deciding it would do', async () => {
    const { account, proforma, invoice, record } = await makeSut();
    const [first, second] = instalmentsOf(record);

    const {
      returns: [reading],
    } = await account();

    expect(reading).toEqual({
      reference: 'ret-7811',
      inNosa: true,
      number: '7811',
      date: RETURN_7811.date,
      amount: 20_000_000n,
      invoice: { reference: 'inv-10347', number: '10347' },
      proforma: { reference: 'ref-1', number: '1405090801' },
      detailCode: CUSTOMER_CODE,
      status: 'undecided',
      flags: ['undecided-return'],
      blockedBy: null,
      proposal: {
        reduction: 14_000_000n,
        credit: 6_000_000n,
        mayForecast: true,
        proformaVersion: 4,
        rows: [
          {
            obligationId: second.id.asString(),
            title: 'قسط 2 فاکتور 10347',
            dueDate: second.dueDate,
            stillOwed: 7_000_000n,
            amount: 7_000_000n,
          },
          {
            obligationId: first.id.asString(),
            title: 'قسط 1 فاکتور 10347',
            dueDate: first.dueDate,
            stillOwed: 7_000_000n,
            amount: 7_000_000n,
          },
        ],
      },
      decision: null,
    });
    expect(await proforma()).toMatchObject({
      invoices: [{ returns: [reading] }],
    });
    expect(await invoice()).toMatchObject({ returns: [reading] });
  });

  it('proposes from the latest due date, listing every obligation still owing, 0 where nothing is taken', async () => {
    const { account } = await makeSut([{ ...RETURN_7811, amount: 5_000_000n }]);

    const {
      returns: [{ proposal }],
    } = await account();

    expect(proposal).toMatchObject({ reduction: 5_000_000n, credit: 0n });
    expect(proposal?.rows.map(({ amount }) => amount)).toEqual([
      5_000_000n,
      0n,
    ]);
  });

  it('raises its flag on both lists and all three pages, each list reading the returns once', async () => {
    const sut = await makeSut([RETURN_7811, RETURN_7790]);
    sut.agreements.holds(invoiceWithTerms());
    sut.salesDocuments.leavesUnlinked(INVOICE_10800);
    const readsOf = async (list: () => Promise<unknown>) => {
      const before = sut.salesDocuments.returnReads;
      await list();
      return sut.salesDocuments.returnReads - before;
    };

    const flags = [
      ...(await sut.customers.execute()),
      ...(await sut.proformas.execute()),
      ...(await sut.invoices.execute()),
      await sut.account(),
      await sut.proforma(),
      await sut.invoice(),
      await sut.invoice('inv-10800'),
    ].map((each) => each.flags);

    expect(flags).toHaveLength(8);
    for (const each of flags) expect(each).toContain('undecided-return');
    expect([
      await readsOf(() => sut.customers.execute()),
      await readsOf(() => sut.proformas.execute()),
      await readsOf(() => sut.invoices.execute()),
      await readsOf(() => sut.plan()),
    ]).toEqual([1, 1, 1, 1]);
  });

  it('of an invoice with its own terms is proposed on them, with nothing to put back into forecast', async () => {
    const { account, agreements } = await makeSut([RETURN_7790]);
    agreements.holds(invoiceWithTerms());

    const {
      returns: [reading],
    } = await account(INVOICE_CUSTOMER.detailCode);

    expect(reading).toMatchObject({
      proforma: null,
      blockedBy: null,
      proposal: {
        reduction: 5_000_000n,
        credit: 0n,
        mayForecast: false,
        proformaVersion: null,
        rows: [
          { title: 'قسط 2 فاکتور 10800', amount: 5_000_000n },
          { title: 'قسط 1 فاکتور 10800', amount: 0n },
        ],
      },
    });
  });

  it('on a closed pro-forma can be decided, but not put back into forecast', async () => {
    const record = convertedProforma(AT);
    record.close('approved', 'پایان', proformaContext(), NOTHING_FREED);
    const { account } = await makeSut([RETURN_7811], record);

    const {
      returns: [reading],
    } = await account();

    expect(reading.blockedBy).toBeNull();
    expect(reading.proposal).toMatchObject({
      mayForecast: false,
      proformaVersion: 5,
    });
  });

  it('makes its customer known when nothing else does', async () => {
    const { customers, account } = await makeSut([
      { ...RETURN_7790, customer: OTHER },
    ]);

    const listed = await customers.execute();

    expect(
      listed.find((each) => each.detailCode === OTHER.detailCode),
    ).toMatchObject({ name: OTHER.name, flags: ['undecided-return'] });
    expect(await account(OTHER.detailCode)).toMatchObject({ name: OTHER.name });
  });

  it('is only the customer’s to see while its invoice is from before the start date, and not decidable', async () => {
    const early = {
      ...RETURN_7811,
      invoice: {
        ...RETURN_7811.invoice!,
        date: CalendarDate.fromString('2026-10-22'),
      },
    };
    const { account, proforma } = await makeSut([early]);

    const page = await account();

    expect(page.flags).toEqual(['return-before-start']);
    expect(page.returns[0]).toMatchObject({
      status: 'before-start',
      blockedBy: null,
      proposal: null,
    });
    const { flags } = await proforma();
    expect(flags).not.toContain('undecided-return');
  });

  it('leaves out a return from before the start date', async () => {
    const { account } = await makeSut([
      { ...RETURN_7811, date: CalendarDate.fromString('2026-10-22') },
    ]);

    expect(await account()).toMatchObject({ returns: [] });
  });
});

describe('a sales return that can’t be decided yet', () => {
  it('waits for a detail code', async () => {
    const { proforma } = await makeSut([{ ...RETURN_7811, customer: null }]);

    expect(await proforma()).toMatchObject({
      invoices: [
        {
          returns: [
            { detailCode: null, blockedBy: 'no-detail-code', proposal: null },
          ],
        },
      ],
    });
  });

  it('waits for its invoice to be converted', async () => {
    const { account } = await makeSut([RETURN_7811], approvedWithBrdTerms(AT));

    expect(await account()).toMatchObject({
      returns: [{ blockedBy: 'invoice-not-converted' }],
    });
  });

  it('waits for its invoice’s own terms', async () => {
    const { account, invoice } = await makeSut([RETURN_7790]);

    const {
      returns: [onAccount],
    } = await account(INVOICE_CUSTOMER.detailCode);

    expect(onAccount.blockedBy).toBe('invoice-without-terms');
    expect(await invoice('inv-10800')).toMatchObject({ returns: [onAccount] });
  });

  it('waits while its pro-forma is another customer’s', async () => {
    const { account, proforma, salesDocuments } = await makeSut();
    salesDocuments.answers({ ...CONVERSION_PROFORMA, customer: OTHER });

    expect(await account()).toMatchObject({
      returns: [{ blockedBy: 'customer-mismatch' }],
    });
    expect(await proforma()).toMatchObject({
      invoices: [{ returns: [{ blockedBy: 'customer-mismatch' }] }],
    });
  });

  it('waits while another account paid its pro-forma', async () => {
    const { account, accounts, record } = await makeSut();
    accounts.holds(
      accountSettling(
        instalmentsOf(record)[0],
        1_000_000n,
        AT,
        OTHER.detailCode,
      ),
    );

    expect(await account()).toMatchObject({
      returns: [{ blockedBy: 'customer-mismatch' }],
    });
  });

  it('waits for the decision on a bounced cheque that paid its invoice', async () => {
    const { account, accounts, record, salesDocuments } = await makeSut();
    const received = cheque('530', '594227', 7_000_000n);
    salesDocuments.receives(bounced(received));
    accounts.holds(
      accountSettling(
        instalmentsOf(record)[0],
        7_000_000n,
        AT,
        CUSTOMER_CODE,
        PROFORMA_SOURCE,
        received,
      ),
    );

    expect(await account()).toMatchObject({
      returns: [{ blockedBy: 'bounced-cheque' }],
    });
  });
});

describe('a decided sales return', () => {
  it('shows what it did, and the version its undo sends back', async () => {
    const { account, accounts, proforma, record } = await makeSut();
    accounts.holds(decided(record));

    const page = await account();

    expect(page.flags).toEqual([]);
    expect(page.returns[0]).toMatchObject({
      status: 'decided',
      flags: [],
      blockedBy: null,
      proposal: null,
      decision: {
        reduction: 14_000_000n,
        credit: 6_000_000n,
        forecast: null,
        by: 'یاشار',
        at: AT,
        proformaVersion: 4,
      },
    });
    const { obligationSettlements } = await proforma();
    const [first] = instalmentsOf(record);
    expect(obligationSettlements.get(first.id.asString())).toMatchObject({
      stillOwed: 0n,
      settlements: [{ kind: 'return', receipt: null, returnNumber: '7811' }],
    });
  });

  it('is named by its return and invoice in the settlements and histories, undone ones too', async () => {
    const record = convertedProforma(AT);
    const held = decided(record, FORECAST);
    const [decision] = held.returnDecisions();
    record.putBackIntoForecast(
      4,
      {
        decisionId: decision.id,
        returnNumber: '7811',
        amount: FORECAST.amount,
        dueDate: FORECAST.date,
      },
      { by: BY, at: AT },
    );
    record.takeBackFromForecast(5, decision.id, 'کالا برنگشت', {
      by: BY,
      at: AT,
    });
    const { account, accounts, proforma } = await makeSut(
      [RETURN_7811],
      record,
    );
    accounts.holds(held);
    const named = {
      reference: 'ret-7811',
      number: '7811',
      invoice: { reference: 'inv-10347', number: '10347' },
    };
    const { settlements: settledBefore } = await account();
    held.undoReturn(
      1,
      decision.id,
      'کالا برنگشت',
      {
        part: RETURN_7811,
        proforma: { expectedVersion: 5, version: 5 },
        forecastConverted: false,
      },
      { by: BY, at: AT, customerName: null },
    );
    accounts.holds(held);

    const page = await account();
    const { history, historyReturns } = await proforma();

    expect(settledBefore.map((each) => each.salesReturn)).toEqual([
      named,
      named,
      named,
    ]);
    expect(
      page.history.map(({ action, salesReturn }) => [action, salesReturn]),
    ).toEqual([
      ['undo-return', named],
      ['decide-return', named],
    ]);
    expect(history.slice(0, 2).map(({ move }) => move)).toEqual([
      'undo-return',
      'decide-return',
    ]);
    expect(historyReturns.get(decision.id)).toEqual(named);
  });

  it('stays on the account once the sales data holds neither the return nor its pro-forma', async () => {
    const { account, accounts, record, salesDocuments, proformas } =
      await makeSut([]);
    accounts.holds(decided(record));

    const [listed] = await proformas.execute();
    expect(listed.flags).toContain('return-mismatch');
    salesDocuments.answers();
    salesDocuments.links();

    const page = await account();

    expect(page.flags).toContain('return-mismatch');
    expect(page.returns).toEqual([
      expect.objectContaining({
        reference: 'ret-7811',
        inNosa: false,
        number: null,
        date: null,
        amount: null,
        invoice: { reference: 'inv-10347', number: null },
        proforma: { reference: 'ref-1', number: null },
        detailCode: CUSTOMER_CODE,
        status: 'decided',
        decision: expect.objectContaining({ proformaVersion: 4 }) as unknown,
      }),
    ]);
  });

  it('moved to another customer is a mismatch on the old account and undecided on the new', async () => {
    const { account, accounts, record } = await makeSut([
      { ...RETURN_7811, customer: OTHER },
    ]);
    accounts.holds(decided(record));

    const {
      returns: [old],
    } = await account();
    const {
      returns: [now],
    } = await account(OTHER.detailCode);

    expect(old).toMatchObject({
      status: 'decided',
      flags: ['return-mismatch'],
      inNosa: true,
    });
    expect(now).toMatchObject({
      status: 'undecided',
      flags: ['undecided-return'],
      blockedBy: 'customer-mismatch',
      decision: null,
    });
  });

  it('that gave credit is a mismatch once its invoice owes again', async () => {
    const { invoice, invoices, accounts, agreements, salesDocuments } =
      await makeSut([RETURN_7790]);
    const agreement = invoiceWithTerms();
    agreements.holds(agreement);
    salesDocuments.leavesUnlinked(INVOICE_10800);
    accounts.holds(accountWithCreditOnlyReturn(agreement, AT));

    const page = await invoice('inv-10800');

    expect(page.flags).toEqual(['return-mismatch']);
    expect(await invoices.execute()).toMatchObject([
      { flags: ['return-mismatch'] },
    ]);
    expect([page.canSaveTerms, page.canRemoveTerms]).toEqual([false, false]);
  });
});

describe('an invoice partly behind a pro-forma', () => {
  it('keeps the terms of its own part open while the return of the other part is decided', async () => {
    const { invoice, agreements, accounts } = await makeSut([]);
    agreements.holds(invoiceWithTerms());
    accounts.holds(accountWithReturnOnProformaPartOf10800(AT));

    expect(await invoice('inv-10800')).toMatchObject({
      canSaveTerms: true,
      canRemoveTerms: true,
      returns: [{ reference: 'ret-7811', status: 'decided' }],
    });
  });
});

describe('two sales returns on one invoice', () => {
  const SMALL = { ...RETURN_7811, amount: 14_000_000n };
  const SECOND = {
    ...RETURN_7811,
    reference: 'ret-7812',
    number: '7812',
    amount: 6_000_000n,
  };

  /** 7811 takes the 14,000,000 owed; 7812 finds nothing owed and is all credit. */
  function bothDecided(record: ProformaStatus) {
    const account = CustomerAccount.opened(CUSTOMER_CODE);
    const instalments = instalmentsOf(record);
    const first = decide(
      account,
      SMALL,
      record,
      {
        partReference: 'ret-7811',
        expectedAmount: 14_000_000n,
        rows: rowsOn(instalments, 7_000_000n, 7_000_000n),
        forecast: null,
      },
      AT,
    );
    decide(
      account,
      SECOND,
      record,
      {
        partReference: 'ret-7812',
        expectedAmount: 6_000_000n,
        rows: [],
        forecast: null,
      },
      AT,
      account.activeSettlements().flatMap((each) =>
        each.obligation === null
          ? []
          : [
              {
                id: each.id,
                kind: 'return' as const,
                accountDetailCode: CUSTOMER_CODE,
                source: each.obligation.source,
                obligationId: each.obligation.obligationId,
                amount: each.amount,
                receiptReference: null,
                awaitedBounces: [],
                returnDecisionId: first.id,
                at: AT,
              },
            ],
      ),
    );
    return { account, first };
  }

  it('match while the invoice owes nothing, credit given or not', async () => {
    const { account, accounts, record } = await makeSut([SMALL, SECOND]);
    accounts.holds(bothDecided(record).account);

    const page = await account();

    expect(page.flags).toEqual([]);
    expect(page.returns.map(({ number, flags }) => [number, flags])).toEqual([
      ['7811', []],
      ['7812', []],
    ]);
    expect(page.creditBalance).toBe(6_000_000n);
  });

  it('make the one that gave credit a mismatch once the other is undone, the plan holding what is owed once', async () => {
    const { account, accounts, record, plan } = await makeSut([SMALL, SECOND]);
    const { account: held, first } = bothDecided(record);
    held.undoReturn(
      2,
      first.id,
      'کالا برنگشت',
      { part: SMALL, proforma: null, forecastConverted: false },
      { by: BY, at: AT, customerName: CUSTOMER_NAME },
    );
    accounts.holds(held);

    const page = await account();

    expect(page.returns.map(({ number, flags }) => [number, flags])).toEqual([
      ['7811', ['undecided-return']],
      ['7812', ['return-mismatch']],
    ]);
    expect(page.flags).toEqual(['undecided-return', 'return-mismatch']);
    const { decisions } = await plan();
    expect(
      decisions
        .filter(({ kind }) => kind.includes('return'))
        .map(({ kind, amount }) => [kind, amount]),
    ).toEqual([['undecided-return', 14_000_000n]]);
  });

  it('never make one that only took from the obligations a mismatch, whatever is still owed', async () => {
    const { account, accounts, record } = await makeSut([
      { ...RETURN_7811, amount: 5_000_000n },
    ]);
    const held = CustomerAccount.opened(CUSTOMER_CODE);
    decide(
      held,
      { ...RETURN_7811, amount: 5_000_000n },
      record,
      {
        partReference: 'ret-7811',
        expectedAmount: 5_000_000n,
        rows: rowsOn(instalmentsOf(record), 5_000_000n),
        forecast: null,
      },
      AT,
    );
    accounts.holds(held);

    expect(await account()).toMatchObject({ flags: [] });
  });
});

describe('an invoice wholly behind pro-formas', () => {
  it('has a page while something was returned of it, with no terms to enter and no pro-forma to look for', async () => {
    const { invoice, agreements } = await makeSut();
    agreements.holds(invoiceWithTerms());

    expect(await invoice()).toMatchObject({
      reference: 'inv-10347',
      invoice: {
        number: '10347',
        date: INVOICE_10347.date,
        customer: CONVERSION_PROFORMA.customer,
        amount: 0n,
      },
      status: 'without-terms',
      stillOwed: null,
      flags: ['undecided-return'],
      version: 0,
      terms: null,
      obligations: [],
      openProformas: [],
      canSaveTerms: false,
      canRemoveTerms: false,
      history: [],
      returns: [{ number: '7811' }],
    });
  });

  it('stays open once the sales data lost it, while a decision in force names it', async () => {
    const { invoice, accounts, record, salesDocuments } = await makeSut([]);
    accounts.holds(decided(record));
    salesDocuments.holdsInvoices();

    expect(await invoice()).toMatchObject({
      reference: 'inv-10347',
      invoice: null,
      terms: null,
      flags: ['return-mismatch'],
      openProformas: [],
      canSaveTerms: false,
      canRemoveTerms: false,
      returns: [{ reference: 'ret-7811', status: 'decided' }],
    });
  });

  it('has none without a return', async () => {
    const { invoice } = await makeSut([]);

    await expect(invoice()).rejects.toBeInstanceOf(SalesInvoiceNotFound);
  });

  it('shows the returns of its own part and of its pro-forma’s together', async () => {
    const own: ReturnPart = {
      ...RETURN_7811,
      reference: 'ret-7813',
      number: '7813',
      proforma: null,
    };
    const { invoice } = await makeSut([RETURN_7811, own]);

    const { returns } = await invoice();
    expect(
      returns.map(({ number, proforma }) => [number, proforma?.number ?? null]),
    ).toEqual([
      ['7811', '1405090801'],
      ['7813', null],
    ]);
  });
});

describe('sales returns in the sales plan', () => {
  it('hold their invoice’s obligations out as one decision, and nothing else of the pro-forma', async () => {
    const { plan } = await makeSut();

    const { decisions, entries } = await plan();

    expect(decisions.filter(({ kind }) => kind === 'undecided-return')).toEqual(
      [
        {
          kind: 'undecided-return',
          dueDate: null,
          amount: 14_000_000n,
          customer: { detailCode: CUSTOMER_CODE, name: CUSTOMER_NAME },
          title: 'فاکتور 10347 · 1405090801',
          proformaReference: null,
          invoiceReference: null,
        },
      ],
    );
    expect(entries.filter(({ column }) => column === 'firm')).toEqual([]);
    expect(
      entries
        .filter(({ column }) => column === 'forecast')
        .map(({ amount }) => amount),
    ).toEqual([28_000_000n, 28_000_000n]);
  });

  it('leave the rest firm once decided, and their credit waiting, in no column', async () => {
    const { plan, accounts, record } = await makeSut();
    accounts.holds(decided(record));

    const { waiting, totals, decisions } = await plan();

    expect(waiting).toEqual({ unallocated: 0n, credit: 6_000_000n });
    expect(totals).toMatchObject({ received: 0n, cheques: 0n, firm: 0n });
    expect(decisions.map(({ kind }) => kind)).not.toContain('undecided-return');
  });

  it('hold the obligations of an invoice with its own terms, titled by it alone', async () => {
    const { plan, agreements, salesDocuments } = await makeSut([RETURN_7790]);
    agreements.holds(invoiceWithTerms());
    salesDocuments.leavesUnlinked(INVOICE_10800);

    const { decisions } = await plan();

    expect(
      decisions
        .filter(
          ({ customer }) =>
            customer?.detailCode === INVOICE_CUSTOMER.detailCode,
        )
        .map(({ kind, title, amount }) => [kind, title, amount]),
    ).toEqual([['undecided-return', 'فاکتور 10800', 50_000_000n]]);
  });

  it('hold nothing of a paid invoice', async () => {
    const { plan, accounts, agreements, salesDocuments } = await makeSut([
      RETURN_7790,
    ]);
    const agreement = invoiceWithTerms();
    agreements.holds(agreement);
    salesDocuments.leavesUnlinked(INVOICE_10800);
    const [first, second] = agreement.obligations();
    // One account each, as two customers' payments of it would stand.
    accounts.holds(
      accountSettling(
        first,
        20_000_000n,
        AT,
        INVOICE_CUSTOMER.detailCode,
        INVOICE_10800_SOURCE,
      ),
    );
    accounts.holds(
      accountSettling(
        second,
        30_000_000n,
        AT,
        OTHER.detailCode,
        INVOICE_10800_SOURCE,
        deposit('521', 30_000_000n),
      ),
    );

    const { decisions } = await plan();

    expect(decisions.map(({ kind }) => kind)).not.toContain('undecided-return');
  });
});
