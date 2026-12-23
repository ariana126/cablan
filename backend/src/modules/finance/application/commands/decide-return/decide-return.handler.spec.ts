import {
  customerLockKey,
  invoiceLockKey,
} from '@finance/application/service/customer-lock';
import {
  accountSettling,
  bounced,
  cheque,
  CUSTOMER_CODE,
  PROFORMA_SOURCE,
} from '@finance/application/support/account-fixtures';
import {
  ACCOUNT_NOW,
  accountHandler,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import { CONVERSION_PROFORMA } from '@finance/application/support/conversion-fixtures';
import {
  INVOICE_10800,
  INVOICE_CUSTOMER,
  invoiceWithTerms,
} from '@finance/application/support/invoice-fixtures';
import {
  convertedProforma,
  decidingAll,
  instalmentsOf,
  RETURN_7790,
  RETURN_7811,
  rowsOn,
} from '@finance/application/support/return-fixtures';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { ReturnDecided } from '@finance/domain/events/return-decided.event';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { ObligationOfAnotherCustomer } from '@finance/domain/exceptions/obligation-of-another-customer.exception';
import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { ProformaNotApproved } from '@finance/domain/exceptions/proforma-not-approved.exception';
import { ReturnAlreadyDecided } from '@finance/domain/exceptions/return-already-decided.exception';
import { ReturnBeforeStart } from '@finance/domain/exceptions/return-before-start.exception';
import { ReturnChequeUndecided } from '@finance/domain/exceptions/return-cheque-undecided.exception';
import { ReturnInvoiceNotConverted } from '@finance/domain/exceptions/return-invoice-not-converted.exception';
import { ReturnInvoiceWithoutTerms } from '@finance/domain/exceptions/return-invoice-without-terms.exception';
import { ReturnNotFound } from '@finance/domain/exceptions/return-not-found.exception';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { NOTHING_FREED } from '@finance/domain/value/proforma-ending';
import { ReturnDecisionRequest } from '@finance/domain/value/return-decision';
import { SettledObligations } from '@finance/domain/value/settled-obligations';

import { DecideReturnCommand } from './decide-return.command';
import { DecideReturnHandler } from './decide-return.handler';

const FORECAST = {
  amount: 20_000_000n,
  date: CalendarDate.fromString('2027-03-10'),
  expectedProformaVersion: 4,
};

/** Return 7811 of invoice 10347, converted on the pro-forma and unpaid. */
async function makeSut() {
  const fakes = accountWriteSources();
  fakes.salesDocuments.holdsReturns(RETURN_7811);
  const record = convertedProforma(new Date('2026-12-24T06:30:00.000Z'));
  await fakes.statuses.save(record);
  return { sut: accountHandler(DecideReturnHandler, fakes), record, ...fakes };
}

/** Return 7790 of invoice 10800, which has terms of its own: 20,000,000 and 30,000,000. */
function invoiceSut() {
  const fakes = accountWriteSources();
  fakes.salesDocuments.answers();
  fakes.salesDocuments.holdsInvoices(INVOICE_10800);
  fakes.salesDocuments.holdsReturns(RETURN_7790);
  const agreement = invoiceWithTerms();
  fakes.agreements.holds(agreement);
  return {
    sut: accountHandler(DecideReturnHandler, fakes),
    agreement,
    ...fakes,
  };
}

function deciding(
  request: ReturnDecisionRequest,
  detailCode = CUSTOMER_CODE,
  expectedVersion = 0,
) {
  return new DecideReturnCommand(detailCode, expectedVersion, request, KARIMI);
}

describe('DecideReturnHandler', () => {
  it('takes the return off its invoice’s obligations and gives the rest as credit, holding the customer’s and the invoice’s locks', async () => {
    const { sut, record, accounts, statuses, unitOfWork } = await makeSut();
    const proformaSaves = statuses.saves;

    await sut.execute(deciding(decidingAll(record)));

    const account = await accounts.find(CUSTOMER_CODE);
    expect(account?.creditBalance()).toBe(6_000_000n);
    expect(account?.returnDecisions()).toEqual([
      expect.objectContaining({
        partReference: 'ret-7811',
        reduction: 14_000_000n,
        credit: 6_000_000n,
        forecast: null,
      }),
    ]);
    expect(unitOfWork.lockKeysTaken()).toEqual([
      customerLockKey(CUSTOMER_CODE),
      invoiceLockKey('inv-10347'),
    ]);
    // Without a forecast nothing of the pro-forma changes: no entry either.
    expect(statuses.saves).toBe(proformaSaves);
  });

  it('names the return, the obligations and the customer in its event', async () => {
    const { sut, record, accounts } = await makeSut();

    await sut.execute(deciding(decidingAll(record)));

    const [event] = accounts.dispatched as ReturnDecided[];
    expect(event).toBeInstanceOf(ReturnDecided);
    expect(event).toMatchObject({
      customerName: 'الکتریک پارس',
      salesReturn: { number: '7811', invoiceNumber: '10347' },
      credit: '6000000',
      forecast: null,
    });
    expect(event.reductions).toEqual([
      {
        source: PROFORMA_SOURCE,
        documentNumber: '1405090801',
        title: 'قسط 1 فاکتور 10347',
        amount: '7000000',
      },
      {
        source: PROFORMA_SOURCE,
        documentNumber: '1405090801',
        title: 'قسط 2 فاکتور 10347',
        amount: '7000000',
      },
    ]);
  });

  it('puts the goods back into the pro-forma’s forecast in the same write, once the account is stored', async () => {
    const { sut, record, accounts, statuses } = await makeSut();
    const accountSave = jest.spyOn(accounts, 'save');
    const proformaSave = jest.spyOn(statuses, 'save');

    await sut.execute(deciding(decidingAll(record, FORECAST)));

    const stored = await statuses.find('ref-1');
    const account = await accounts.find(CUSTOMER_CODE);
    const [accountStored] = accountSave.mock.invocationCallOrder;
    const [proformaStored] = proformaSave.mock.invocationCallOrder;
    expect(accountStored).toBeLessThan(proformaStored);
    expect(stored?.version()).toBe(5);
    expect(stored?.obligations().at(-1)).toMatchObject({
      termTitle: 'پیش‌بینی مرجوعی 7811',
      kind: 'forecast',
      amount: 20_000_000n,
      dueDate: FORECAST.date,
      returnDecisionId: account?.returnDecisions()[0].id,
    });
  });

  it('decides a return of an invoice with terms of its own', async () => {
    const { sut, agreement, accounts, unitOfWork } = invoiceSut();
    const [, second] = agreement.obligations();

    await sut.execute(
      deciding(
        {
          partReference: 'ret-7790',
          expectedAmount: 5_000_000n,
          rows: rowsOn([second], 5_000_000n),
          forecast: null,
        },
        INVOICE_CUSTOMER.detailCode,
      ),
    );

    const [event] = accounts.dispatched as ReturnDecided[];
    expect(event.customerName).toBe('پناهنده');
    expect(event.reductions).toEqual([
      expect.objectContaining({
        documentNumber: '10800',
        title: 'قسط 2 فاکتور 10800',
        amount: '5000000',
      }),
    ]);
    expect(unitOfWork.lockKeysTaken()).toEqual([
      customerLockKey(INVOICE_CUSTOMER.detailCode),
      invoiceLockKey('inv-10800'),
    ]);
  });

  it('decides a return on a closed pro-forma, but puts nothing back into its forecast', async () => {
    const { sut, record, statuses, accounts } = await makeSut();
    const closed = (await statuses.find('ref-1'))!;
    closed.close(
      'approved',
      'پایان',
      {
        proforma: CONVERSION_PROFORMA,
        by: { userId: 'user-0', name: 'یاشار' },
        at: ACCOUNT_NOW,
        settled: SettledObligations.none(),
        invoicesWithDecidedReturns: null,
      },
      NOTHING_FREED,
    );
    await statuses.save(closed);

    await expect(
      sut.execute(
        deciding(
          decidingAll(record, { ...FORECAST, expectedProformaVersion: 5 }),
        ),
      ),
    ).rejects.toBeInstanceOf(ProformaNotApproved);
    await sut.execute(deciding(decidingAll(record)));

    expect(accounts.saves).toBe(1);
  });

  it('refuses a pro-forma that moved on since the user saw it, saving nothing', async () => {
    const { sut, record, accounts, statuses } = await makeSut();
    const saves = statuses.saves;

    await expect(
      sut.execute(
        deciding(
          decidingAll(record, { ...FORECAST, expectedProformaVersion: 3 }),
        ),
      ),
    ).rejects.toBeInstanceOf(ProformaChanged);
    expect([accounts.saves, statuses.saves]).toEqual([0, saves]);
  });

  it('answers a race lost on the pro-forma as the pro-forma changed', async () => {
    const { sut, record, statuses } = await makeSut();
    const winner = (await statuses.find('ref-1'))!;
    statuses.commitsBeforeNextSave(() => {
      winner.putBackIntoForecast(
        4,
        {
          decisionId: 'other',
          returnNumber: '7812',
          amount: 1n,
          dueDate: FORECAST.date,
        },
        { by: { userId: 'user-0', name: 'یاشار' }, at: ACCOUNT_NOW },
      );
      return winner;
    });

    await expect(
      sut.execute(deciding(decidingAll(record, FORECAST))),
    ).rejects.toBeInstanceOf(ProformaChanged);
  });

  it('refuses a version other than the account’s before anything else', async () => {
    const { sut, record, salesDocuments } = await makeSut();
    salesDocuments.holdsReturns();
    salesDocuments.receives(cheque('530', '594227', 8_000_000n));

    await expect(
      sut.execute(deciding(decidingAll(record), CUSTOMER_CODE, 1)),
    ).rejects.toBeInstanceOf(CustomerAccountChanged);
  });

  it.each([
    ['not in the sales data', null],
    [
      'another customer’s now',
      { ...RETURN_7811, customer: { detailCode: '02/1/001', name: 'آرین' } },
    ],
    [
      'dated before the start date',
      { ...RETURN_7811, date: CalendarDate.fromString('2026-10-22') },
    ],
  ])('finds no return %s', async (_case, held) => {
    const { sut, record, salesDocuments } = await makeSut();
    salesDocuments.holdsReturns(...(held === null ? [] : [held]));

    await expect(
      sut.execute(deciding(decidingAll(record))),
    ).rejects.toBeInstanceOf(ReturnNotFound);
  });

  it('refuses a return whose invoice was not found', async () => {
    const { sut, record, salesDocuments } = await makeSut();
    salesDocuments.holdsReturns({
      ...RETURN_7811,
      invoice: null,
      proforma: null,
    });

    await expect(
      sut.execute(deciding(decidingAll(record))),
    ).rejects.toBeInstanceOf(ReturnBeforeStart);
  });

  it('refuses while the invoice is not converted on the pro-forma', async () => {
    const { sut, record, salesDocuments } = await makeSut();
    salesDocuments.holdsReturns({
      ...RETURN_7811,
      invoice: { ...RETURN_7811.invoice!, reference: 'inv-10412' },
    });

    await expect(
      sut.execute(deciding(decidingAll(record))),
    ).rejects.toBeInstanceOf(ReturnInvoiceNotConverted);
  });

  it('refuses while an invoice without a pro-forma has no terms', async () => {
    const { sut, record, salesDocuments } = await makeSut();
    salesDocuments.holdsInvoices(INVOICE_10800);
    salesDocuments.holdsReturns({
      ...RETURN_7790,
      customer: RETURN_7811.customer,
    });

    await expect(
      sut.execute(
        deciding({
          ...decidingAll(record),
          partReference: 'ret-7790',
          expectedAmount: 5_000_000n,
        }),
      ),
    ).rejects.toBeInstanceOf(ReturnInvoiceWithoutTerms);
  });

  it('refuses a return on a pro-forma that is another customer’s now', async () => {
    const { sut, record, salesDocuments } = await makeSut();
    salesDocuments.answers({
      ...CONVERSION_PROFORMA,
      customer: { detailCode: '02/1/001', name: 'آرین' },
    });

    await expect(
      sut.execute(deciding(decidingAll(record))),
    ).rejects.toBeInstanceOf(ObligationOfAnotherCustomer);
  });

  it.each([
    ['still this customer’s', CUSTOMER_CODE],
    ['another customer’s by now', '02/1/001'],
  ])(
    'refuses while a bounced cheque that paid the invoice, %s, is undecided',
    async (_case, holder) => {
      const { sut, record, accounts, salesDocuments } = await makeSut();
      const received = cheque('530', '594227', 7_000_000n);
      const [first, second] = instalmentsOf(record);
      accounts.holds(
        accountSettling(
          first,
          7_000_000n,
          ACCOUNT_NOW,
          CUSTOMER_CODE,
          PROFORMA_SOURCE,
          received,
        ),
      );
      salesDocuments.receives({
        ...bounced(received),
        customer: { detailCode: holder, name: 'هر کس' },
      });

      await expect(
        sut.execute(
          deciding(
            {
              ...decidingAll(record),
              rows: rowsOn([second], 7_000_000n),
            },
            CUSTOMER_CODE,
            1,
          ),
        ),
      ).rejects.toBeInstanceOf(ReturnChequeUndecided);
    },
  );

  it('decides one return once, also from two customers’ accounts', async () => {
    const { sut, record, accounts, salesDocuments, statuses } = await makeSut();
    await sut.execute(deciding(decidingAll(record)));

    await expect(
      sut.execute(deciding(decidingAll(record), CUSTOMER_CODE, 1)),
    ).rejects.toBeInstanceOf(ReturnAlreadyDecided);

    // The return and its pro-forma moved to another customer since.
    const other = { detailCode: '02/1/001', name: 'آرین' };
    salesDocuments.answers({ ...CONVERSION_PROFORMA, customer: other });
    salesDocuments.holdsReturns({ ...RETURN_7811, customer: other });
    jest.spyOn(accounts, 'activeOn').mockResolvedValue([]);
    await expect(
      sut.execute(deciding(decidingAll(record), other.detailCode)),
    ).rejects.toBeInstanceOf(ReturnAlreadyDecided);
    const stored = await statuses.find('ref-1');
    expect(stored?.version()).toBe(4);
    expect(await accounts.find(CUSTOMER_CODE)).toBeInstanceOf(CustomerAccount);
  });
});
