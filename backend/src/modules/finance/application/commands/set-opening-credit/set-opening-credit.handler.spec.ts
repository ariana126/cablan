import { CustomerAccountNotFound } from '@finance/application/exceptions';
import { CUSTOMER_CODE } from '@finance/application/support/account-fixtures';
import {
  accountHandler,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import {
  INVOICE_10800,
  INVOICE_CUSTOMER,
  invoiceWithTerms,
  invoiceWithTermsRemoved,
} from '@finance/application/support/invoice-fixtures';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { OpeningCreditSet } from '@finance/domain/events/opening-credit-set.event';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';

import { SetOpeningCreditCommand } from './set-opening-credit.command';
import { SetOpeningCreditHandler } from './set-opening-credit.handler';

function makeSut() {
  const fakes = accountWriteSources();
  return { sut: accountHandler(SetOpeningCreditHandler, fakes), ...fakes };
}

const setting = (detailCode: string) =>
  new SetOpeningCreditCommand(detailCode, 0, 1n, 'دلیل', KARIMI);

describe('SetOpeningCreditHandler', () => {
  it('sets the opening credit of a customer known by a pro-forma, named as the sales data names it', async () => {
    const { sut, accounts } = makeSut();

    await sut.execute(
      new SetOpeningCreditCommand(
        CUSTOMER_CODE,
        0,
        5_000_000n,
        'مانده پیش از شروع',
        KARIMI,
      ),
    );

    const stored = await accounts.find(CUSTOMER_CODE);
    expect(stored?.openingCredit()).toBe(5_000_000n);
    const [event] = accounts.dispatched as OpeningCreditSet[];
    expect(event.customerName).toBe('الکتریک پارس');
    expect([event.from, event.to]).toEqual(['0', '5000000']);
  });

  it('refuses a customer finance does not know', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(
        new SetOpeningCreditCommand('09/9/999', 0, 1n, 'دلیل', KARIMI),
      ),
    ).rejects.toThrow(CustomerAccountNotFound);
  });

  it('sets the opening credit of a customer known only through an invoice with terms', async () => {
    const { sut, accounts, agreements, salesDocuments } = makeSut();
    agreements.holds(invoiceWithTerms());
    salesDocuments.holdsInvoices(INVOICE_10800);

    await sut.execute(
      new SetOpeningCreditCommand('02/5/700', 0, 1n, 'دلیل', KARIMI),
    );

    const [event] = accounts.dispatched as OpeningCreditSet[];
    expect(event.customerName).toBe('پناهنده');
  });

  it('refuses a customer of an invoice whose terms were removed and that is wholly linked since', async () => {
    const { sut, agreements, salesDocuments } = makeSut();
    agreements.holds(invoiceWithTermsRemoved());
    salesDocuments.holdsInvoices(INVOICE_10800);

    await expect(
      sut.execute(
        new SetOpeningCreditCommand('02/5/700', 0, 1n, 'دلیل', KARIMI),
      ),
    ).rejects.toThrow(CustomerAccountNotFound);
  });

  it('reads no invoice for a customer the receipts or pro-formas name', async () => {
    const { sut, agreements, salesDocuments } = makeSut();
    agreements.holds(invoiceWithTerms());

    await sut.execute(
      new SetOpeningCreditCommand(CUSTOMER_CODE, 0, 1n, 'دلیل', KARIMI),
    );

    expect(salesDocuments.invoicesAsked).toEqual([]);
  });

  describe('of a customer only an invoice without terms names', () => {
    const PANAHANDEH = INVOICE_CUSTOMER.detailCode;

    it('sets it, named as the invoice names the customer', async () => {
      const { sut, accounts, salesDocuments } = makeSut();
      salesDocuments.leavesUnlinked(INVOICE_10800);

      await sut.execute(setting(PANAHANDEH));

      const [event] = accounts.dispatched as OpeningCreditSet[];
      expect(event.customerName).toBe('پناهنده');
      expect(salesDocuments.unlinkedReads).toBe(1);
    });

    it.each([
      ['wholly linked', { amount: 0n }],
      [
        'dated before the start date',
        { date: CalendarDate.fromString('2026-10-22') },
      ],
    ])('refuses it by an invoice %s', async (_, facts) => {
      const { sut, salesDocuments } = makeSut();
      salesDocuments.leavesUnlinked({ ...INVOICE_10800, ...facts });

      await expect(sut.execute(setting(PANAHANDEH))).rejects.toThrow(
        CustomerAccountNotFound,
      );
    });

    it('looks for no such invoice when the customer is known already, by a record alone too', async () => {
      const { sut, accounts, salesDocuments } = makeSut();
      salesDocuments.leavesUnlinked(INVOICE_10800);
      accounts.holds(CustomerAccount.opened(PANAHANDEH));

      await sut.execute(setting(CUSTOMER_CODE));
      await sut.execute(setting(PANAHANDEH));

      expect(salesDocuments.unlinkedReads).toBe(0);
    });
  });
});
