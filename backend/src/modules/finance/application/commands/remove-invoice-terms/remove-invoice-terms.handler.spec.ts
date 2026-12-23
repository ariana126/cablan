import { accountSettling } from '@finance/application/support/account-fixtures';
import {
  ACCOUNT_NOW,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import {
  INVOICE_10800,
  INVOICE_10800_SOURCE,
  INVOICE_CUSTOMER,
  invoiceWithTerms,
  invoiceWithTermsRemoved,
} from '@finance/application/support/invoice-fixtures';
import {
  accountWithCreditOnlyReturn,
  accountWithReturnOnProformaPartOf10800,
} from '@finance/application/support/return-fixtures';
import { InvoiceTermsRemoved } from '@finance/domain/events/invoice-terms-removed.event';
import { InvoiceAgreementChanged } from '@finance/domain/exceptions/invoice-agreement-changed.exception';
import { InvoiceReturnDecided } from '@finance/domain/exceptions/invoice-return-decided.exception';
import { InvoiceTermsMissing } from '@finance/domain/exceptions/invoice-terms-missing.exception';
import { ObligationSettled } from '@finance/domain/exceptions/obligation-settled.exception';
import { ReasonRequired } from '@finance/domain/exceptions/reason-required.exception';
import { SalesInvoiceNotFound } from '@finance/domain/exceptions/sales-invoice-not-found.exception';

import { RemoveInvoiceTermsCommand } from './remove-invoice-terms.command';
import { RemoveInvoiceTermsHandler } from './remove-invoice-terms.handler';

function makeSut() {
  const fakes = accountWriteSources();
  fakes.salesDocuments.holdsInvoices(INVOICE_10800);
  const sut = new RemoveInvoiceTermsHandler(
    fakes.salesDocuments,
    fakes.startDates,
    fakes.agreements,
    fakes.accounts,
    fakes.statuses,
    fakes.accounts,
    fakes.displayNames,
    fakes.clock,
    fakes.unitOfWork,
  );
  return { sut, ...fakes };
}

function removing(version = 1, reason: string | null = 'اشتباه ثبت شد') {
  return new RemoveInvoiceTermsCommand('inv-10800', version, reason, KARIMI);
}

describe('RemoveInvoiceTermsHandler', () => {
  it('removes the terms, taking every obligation out, holding the invoice’s lock', async () => {
    const { sut, agreements, unitOfWork } = makeSut();
    agreements.holds(invoiceWithTerms());

    await sut.execute(removing());

    const saved = await agreements.find('inv-10800');
    expect(saved?.terms()).toBeNull();
    expect(saved?.activeTotal()).toBe(0n);
    expect(saved?.history().at(-1)).toMatchObject({
      action: 'remove-terms',
      by: { name: 'کریمی' },
      reason: 'اشتباه ثبت شد',
    });
    expect(unitOfWork.lockKeysTaken()).toEqual(['finance:invoice:inv-10800']);
  });

  it('works for an invoice no longer in the sales data', async () => {
    const { sut, agreements, salesDocuments } = makeSut();
    agreements.holds(invoiceWithTerms());
    salesDocuments.holdsInvoices();

    await sut.execute(removing());

    expect(agreements.dispatched).toEqual([
      new InvoiceTermsRemoved('inv-10800', null, null, 'اشتباه ثبت شد'),
    ]);
  });

  it('refuses an invoice without a record as not found', async () => {
    const { sut } = makeSut();

    await expect(sut.execute(removing(0))).rejects.toBeInstanceOf(
      SalesInvoiceNotFound,
    );
  });

  it('refuses a version another user moved, then terms already removed', async () => {
    const { sut, agreements } = makeSut();
    agreements.holds(invoiceWithTermsRemoved());

    await expect(sut.execute(removing(1))).rejects.toBeInstanceOf(
      InvoiceAgreementChanged,
    );
    await expect(sut.execute(removing(2))).rejects.toBeInstanceOf(
      InvoiceTermsMissing,
    );
  });

  it('refuses while an obligation of it is settled, before asking the reason', async () => {
    const { sut, agreements, accounts } = makeSut();
    const agreement = invoiceWithTerms();
    agreements.holds(agreement);
    accounts.holds(
      accountSettling(
        agreement.obligations()[1],
        5_000_000n,
        ACCOUNT_NOW,
        INVOICE_CUSTOMER.detailCode,
        INVOICE_10800_SOURCE,
      ),
    );

    await expect(sut.execute(removing(1, null))).rejects.toBeInstanceOf(
      ObligationSettled,
    );
  });

  it('refuses while a return of it is decided, though nothing is settled any more', async () => {
    const { sut, agreements, accounts } = makeSut();
    const agreement = invoiceWithTerms();
    agreements.holds(agreement);
    accounts.holds(accountWithCreditOnlyReturn(agreement, ACCOUNT_NOW));

    await expect(sut.execute(removing(1, null))).rejects.toBeInstanceOf(
      InvoiceReturnDecided,
    );
  });

  it('removes the terms of the rest of an invoice whose return on a pro-forma is decided', async () => {
    const { sut, agreements, accounts } = makeSut();
    agreements.holds(invoiceWithTerms());
    accounts.holds(accountWithReturnOnProformaPartOf10800(ACCOUNT_NOW));

    await sut.execute(removing());

    const stored = await agreements.find('inv-10800');
    expect(stored?.terms()).toBeNull();
  });

  it('asks a reason', async () => {
    const { sut, agreements } = makeSut();
    agreements.holds(invoiceWithTerms());

    await expect(sut.execute(removing(1, ' '))).rejects.toBeInstanceOf(
      ReasonRequired,
    );
  });
});
