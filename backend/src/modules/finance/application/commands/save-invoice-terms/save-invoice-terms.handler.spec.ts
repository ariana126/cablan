import { accountSettling } from '@finance/application/support/account-fixtures';
import {
  ACCOUNT_NOW,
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
  TWO_INSTALMENTS,
  WHOLE_ON_INVOICE_DAY,
} from '@finance/application/support/invoice-fixtures';
import {
  accountWithCreditOnlyReturn,
  accountWithReturnOnProformaPartOf10800,
} from '@finance/application/support/return-fixtures';
import { InvoiceTermsRegistered } from '@finance/domain/events/invoice-terms-registered.event';
import { InvoiceAgreementChanged } from '@finance/domain/exceptions/invoice-agreement-changed.exception';
import { InvoiceReturnDecided } from '@finance/domain/exceptions/invoice-return-decided.exception';
import { InvoiceStillConverted } from '@finance/domain/exceptions/invoice-still-converted.exception';
import { ObligationSettled } from '@finance/domain/exceptions/obligation-settled.exception';
import { ReasonRequired } from '@finance/domain/exceptions/reason-required.exception';
import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { SalesInvoiceAmountChanged } from '@finance/domain/exceptions/sales-invoice-amount-changed.exception';
import { SalesInvoiceNotFound } from '@finance/domain/exceptions/sales-invoice-not-found.exception';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';

import { SaveInvoiceTermsCommand } from './save-invoice-terms.command';
import { SaveInvoiceTermsHandler } from './save-invoice-terms.handler';

function makeSut(...invoices: UnlinkedInvoice[]) {
  const fakes = accountWriteSources();
  fakes.salesDocuments.holdsInvoices(...invoices);
  const sut = new SaveInvoiceTermsHandler(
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

function saving(
  overrides: {
    version?: number;
    amount?: bigint;
    reason?: string | null;
    terms?: typeof TWO_INSTALMENTS;
  } = {},
) {
  return new SaveInvoiceTermsCommand(
    'inv-10800',
    overrides.version ?? 0,
    overrides.amount ?? 50_000_000n,
    overrides.reason ?? null,
    (overrides.terms ?? TWO_INSTALMENTS).list(),
    KARIMI,
  );
}

describe('SaveInvoiceTermsHandler', () => {
  it('registers the terms as firm obligations at once, by the actor as named now', async () => {
    const { sut, agreements } = makeSut(INVOICE_10800);

    await sut.execute(saving());

    const saved = await agreements.find('inv-10800');
    expect(
      saved
        ?.obligations()
        .map((each) => [
          each.termTitle,
          each.kind,
          each.amount,
          each.dueDate.asString(),
        ]),
    ).toEqual([
      ['قسط 1', 'firm', 20_000_000n, '2026-12-24'],
      ['قسط 2', 'firm', 30_000_000n, '2027-02-22'],
    ]);
    expect(saved?.history()).toEqual([
      {
        action: 'register-terms',
        by: { userId: KARIMI.asString(), name: 'کریمی' },
        at: ACCOUNT_NOW,
        reason: null,
      },
    ]);
    expect(agreements.dispatched).toEqual([expect.any(InvoiceTermsRegistered)]);
  });

  it('saves them again with a reason, taking the former obligations out', async () => {
    const { sut, agreements } = makeSut(INVOICE_10800);
    agreements.holds(invoiceWithTerms());

    await sut.execute(
      saving({ version: 1, reason: 'توافق جدید', terms: WHOLE_ON_INVOICE_DAY }),
    );

    const saved = await agreements.find('inv-10800');
    expect(saved?.version()).toBe(2);
    expect(
      saved?.obligations().map((each) => [each.amount, each.isActive()]),
    ).toEqual([
      [20_000_000n, false],
      [30_000_000n, false],
      [50_000_000n, true],
    ]);
  });

  it('reads the invoice once, before taking its lock', async () => {
    const { sut, salesDocuments, unitOfWork } = makeSut(INVOICE_10800);

    await sut.execute(saving());

    expect(salesDocuments.invoicesAsked).toEqual([['inv-10800']]);
    expect(unitOfWork.lockKeysTaken()).toEqual(['finance:invoice:inv-10800']);
  });

  it.each<[string, UnlinkedInvoice[]]>([
    ['gone from the sales data', []],
    [
      'before the start date',
      [{ ...INVOICE_10800, date: CalendarDate.fromString('2026-10-22') }],
    ],
    ['wholly linked', [{ ...INVOICE_10800, amount: 0n }]],
  ])('refuses an invoice %s, before the version', async (_, invoices) => {
    const { sut, agreements } = makeSut(...invoices);

    await expect(sut.execute(saving({ version: 7 }))).rejects.toBeInstanceOf(
      SalesInvoiceNotFound,
    );
    expect(agreements.saves).toBe(0);
  });

  it('refuses a version another user moved', async () => {
    const { sut, agreements } = makeSut(INVOICE_10800);
    agreements.holds(invoiceWithTerms());

    await expect(sut.execute(saving())).rejects.toBeInstanceOf(
      InvoiceAgreementChanged,
    );
  });

  it('reads a lost race as an agreement changed', async () => {
    const { sut, agreements } = makeSut(INVOICE_10800);
    agreements.commitsBeforeNextSave(() => invoiceWithTerms());

    await expect(sut.execute(saving())).rejects.toBeInstanceOf(
      InvoiceAgreementChanged,
    );
  });

  it('refuses an amount the user did not see', async () => {
    const { sut } = makeSut(INVOICE_10800);

    await expect(
      sut.execute(saving({ amount: 40_000_000n })),
    ).rejects.toBeInstanceOf(SalesInvoiceAmountChanged);
  });

  it('refuses while an obligation of it is settled', async () => {
    const { sut, agreements, accounts } = makeSut(INVOICE_10800);
    const agreement = invoiceWithTerms();
    agreements.holds(agreement);
    accounts.holds(
      accountSettling(
        agreement.obligations()[0],
        5_000_000n,
        ACCOUNT_NOW,
        INVOICE_CUSTOMER.detailCode,
        INVOICE_10800_SOURCE,
      ),
    );

    await expect(
      sut.execute(saving({ version: 1, reason: 'توافق جدید' })),
    ).rejects.toMatchObject({
      constructor: ObligationSettled,
      titles: ['قسط 1'],
    });
  });

  it('refuses while a return of it is decided, though nothing is settled any more', async () => {
    const { sut, agreements, accounts } = makeSut(INVOICE_10800);
    const agreement = invoiceWithTerms();
    agreements.holds(agreement);
    accounts.holds(accountWithCreditOnlyReturn(agreement, ACCOUNT_NOW));

    await expect(
      sut.execute(saving({ version: 1, reason: 'توافق جدید' })),
    ).rejects.toBeInstanceOf(InvoiceReturnDecided);
  });

  it('saves terms for the rest of an invoice whose return on a pro-forma is decided', async () => {
    const { sut, agreements, accounts } = makeSut(INVOICE_10800);
    accounts.holds(accountWithReturnOnProformaPartOf10800(ACCOUNT_NOW));

    await sut.execute(saving());

    const stored = await agreements.find('inv-10800');
    expect(stored?.version()).toBe(1);
  });

  it('asks a reason while terms are in force', async () => {
    const { sut, agreements } = makeSut(INVOICE_10800);
    agreements.holds(invoiceWithTerms());

    await expect(sut.execute(saving({ version: 1 }))).rejects.toBeInstanceOf(
      ReasonRequired,
    );
  });

  it('refuses an invoice converted on a pro-forma the sales data no longer links it to', async () => {
    const { sut, statuses } = makeSut(INVOICE_10800);
    const linked = linkedInvoice('10800', 50_000_000n, '2026-12-24');
    const record = approvedWithBrdTerms(ACCOUNT_NOW);
    const proposal = record.proposeConversion(linked, CONVERSION_PROFORMA);
    record.convertInvoice(3, linked, 50_000_000n, proposal, null, {
      proforma: CONVERSION_PROFORMA,
      by: { userId: 'user-0', name: 'یاشار' },
      at: ACCOUNT_NOW,
      settled: SettledObligations.none(),
      invoicesWithDecidedReturns: new Set<string>(),
    });
    await statuses.save(record);

    await expect(sut.execute(saving())).rejects.toBeInstanceOf(
      InvoiceStillConverted,
    );
  });

  it('lets the sales data being unreadable through', async () => {
    const { sut, salesDocuments } = makeSut(INVOICE_10800);
    salesDocuments.becomesUnreachable();

    await expect(sut.execute(saving())).rejects.toBeInstanceOf(
      SalesDataUnavailable,
    );
  });
});
