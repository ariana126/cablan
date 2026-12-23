import {
  accountSettling,
  bounced,
  cheque,
} from '@finance/application/support/account-fixtures';
import {
  ACCOUNT_NOW,
  accountWriteSources,
} from '@finance/application/support/account-write-sources';
import {
  BRD_TERMS,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';
import {
  INVOICE_10800,
  INVOICE_10800_SOURCE,
  INVOICE_CUSTOMER,
  invoiceWithTerms,
  invoiceWithTermsRemoved,
  WHOLE_ON_INVOICE_DAY,
} from '@finance/application/support/invoice-fixtures';
import { SalesInvoiceNotFound } from '@finance/domain/exceptions/sales-invoice-not-found.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { DeliverySchedule } from '@finance/domain/value/delivery-schedule';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { SettlementTerm } from '@finance/domain/value/settlement-term';
import { SettlementTerms } from '@finance/domain/value/settlement-terms';

import { GetInvoiceHandler } from './get-invoice.handler';
import { GetInvoiceQuery } from './get-invoice.query';

const QUERY = new GetInvoiceQuery('inv-10800');

function makeSut() {
  const fakes = accountWriteSources();
  fakes.salesDocuments.holdsInvoices(INVOICE_10800);
  const sut = new GetInvoiceHandler(
    fakes.salesDocuments,
    fakes.startDates,
    fakes.agreements,
    fakes.accounts,
    fakes.statuses,
    fakes.statuses,
    fakes.accounts,
  );
  return { sut, ...fakes };
}

/** A pro-forma of the invoice's customer. */
function proforma(
  number: string,
  overrides: Partial<ProformaSummary> = {},
): ProformaSummary {
  return {
    ...CONVERSION_PROFORMA,
    reference: `ref-${number}`,
    number,
    customer: INVOICE_CUSTOMER,
    ...overrides,
  };
}

const PREPAID = SettlementTerms.of([
  SettlementTerm.of({
    prepayment: true,
    amount: { kind: 'remainder' },
    methods: ['cash'],
    due: { basis: 'after-approval', days: 3 },
  }),
]);

function writingOn(of: ProformaSummary) {
  return {
    proforma: of,
    by: { userId: 'user-0', name: 'یاشار' },
    at: ACCOUNT_NOW,
    settled: SettledObligations.none(),
    invoicesWithDecidedReturns: new Set<string>(),
  };
}

function recordOf(
  of: ProformaSummary,
  terms: SettlementTerms = BRD_TERMS,
  approved = true,
): ProformaStatus {
  const record = ProformaStatus.untouched(of.reference);
  record.saveDeliveries(
    0,
    DeliverySchedule.of([
      { number: 1, date: CalendarDate.fromString('2026-12-26'), note: null },
    ]),
    null,
    writingOn(of),
  );
  record.saveTerms(1, terms, null, writingOn(of));
  if (approved) {
    record.approve(
      'awaiting',
      CalendarDate.fromString('2026-12-03'),
      writingOn(of),
    );
  }
  return record;
}

function converted(
  record: ProformaStatus,
  of: ProformaSummary,
  number: string,
  amount: bigint,
): ProformaStatus {
  const invoice = linkedInvoice(number, amount, '2026-12-23', of.reference);
  record.convertInvoice(
    3,
    invoice,
    amount,
    record.proposeConversion(invoice, of),
    null,
    writingOn(of),
  );
  return record;
}

describe('GetInvoiceHandler', () => {
  it('reads an invoice nobody entered terms for', async () => {
    const { sut } = makeSut();

    expect(await sut.execute(QUERY)).toEqual({
      reference: 'inv-10800',
      invoice: INVOICE_10800,
      status: 'without-terms',
      stillOwed: null,
      flags: [],
      version: 0,
      terms: null,
      obligations: [],
      openProformas: [],
      canSaveTerms: true,
      canRemoveTerms: false,
      returns: [],
      history: [],
    });
  });

  it('reads the terms, their obligations — active first, then out, each in term order — and the history newest first', async () => {
    const { sut, agreements } = makeSut();
    const agreement = invoiceWithTerms();
    agreement.saveTerms(
      { version: 1, amount: 50_000_000n },
      WHOLE_ON_INVOICE_DAY,
      'توافق جدید',
      0n,
      {
        invoice: INVOICE_10800,
        by: { userId: 'user-0', name: 'یاشار' },
        at: ACCOUNT_NOW,
        settled: SettledObligations.none(),
        returnDecided: false,
      },
    );
    agreements.holds(agreement);

    const page = await sut.execute(QUERY);

    expect(page.version).toBe(2);
    expect(page.terms?.list()).toEqual(WHOLE_ON_INVOICE_DAY.list());
    expect(
      page.obligations.map(({ obligation, settlement }) => [
        obligation.termTitle,
        obligation.amount,
        obligation.state,
        settlement.stillOwed,
      ]),
    ).toEqual([
      ['قسط 1', 50_000_000n, 'active', 50_000_000n],
      ['قسط 1', 20_000_000n, 'out', 20_000_000n],
      ['قسط 2', 30_000_000n, 'out', 30_000_000n],
    ]);
    expect(page.history.map((entry) => entry.action)).toEqual([
      'change-terms',
      'register-terms',
    ]);
    expect([page.canSaveTerms, page.canRemoveTerms]).toEqual([true, true]);
  });

  it('shows what paid it, flags its bounced cheque, and lets its terms be neither saved nor removed', async () => {
    const { sut, agreements, accounts, salesDocuments } = makeSut();
    const agreement = invoiceWithTerms();
    agreements.holds(agreement);
    const received = cheque('530', '594227', 8_000_000n);
    salesDocuments.receives(bounced(received));
    accounts.holds(
      accountSettling(
        agreement.obligations()[0],
        5_000_000n,
        ACCOUNT_NOW,
        INVOICE_CUSTOMER.detailCode,
        INVOICE_10800_SOURCE,
        received,
      ),
    );

    const page = await sut.execute(QUERY);

    expect(page.stillOwed).toBe(45_000_000n);
    expect(page.flags).toEqual(['bounced-cheque']);
    expect(page.obligations[0].settlement).toMatchObject({
      settled: 5_000_000n,
      stillOwed: 15_000_000n,
      settlements: [
        {
          kind: 'allocation',
          amount: 5_000_000n,
          accountDetailCode: '02/5/700',
          receipt: { reference: 'chq-530-594227', inNosa: true },
        },
      ],
    });
    expect([page.canSaveTerms, page.canRemoveTerms]).toEqual([false, false]);
  });

  it('names the customer’s approved and closed pro-formas not fully invoiced, with what is left of each, by number', async () => {
    const { sut, salesDocuments, statuses } = makeSut();
    const partly = proforma('1405090201');
    const prepaid = proforma('1405090300');
    const closed = proforma('1405090110');
    const awaiting = proforma('1405090401');
    const invoiced = proforma('1405090402');
    const another = proforma('1405090403', {
      customer: CONVERSION_PROFORMA.customer,
    });
    const early = proforma('1405090404', {
      date: CalendarDate.fromString('2026-10-22'),
    });
    salesDocuments.answers(
      prepaid,
      partly,
      closed,
      awaiting,
      invoiced,
      another,
      early,
    );
    const closing = recordOf(closed);
    closing.close('approved', 'مختومه شد', writingOn(closed));
    for (const record of [
      converted(recordOf(partly), partly, '10347', 20_000_000n),
      recordOf(prepaid, PREPAID),
      closing,
      recordOf(awaiting, BRD_TERMS, false),
      converted(recordOf(invoiced), invoiced, '10348', 100_000_000n),
      recordOf(another),
      recordOf(early),
    ]) {
      await statuses.save(record);
    }

    const page = await sut.execute(QUERY);

    expect(page.openProformas).toEqual([
      {
        proformaReference: 'ref-1405090110',
        proformaNumber: '1405090110',
        amount: 30_000_000n,
      },
      {
        proformaReference: 'ref-1405090201',
        proformaNumber: '1405090201',
        amount: 80_000_000n,
      },
      {
        proformaReference: 'ref-1405090300',
        proformaNumber: '1405090300',
        amount: 100_000_000n,
      },
    ]);
  });

  it('names none for a customer with no detail code', async () => {
    const { sut, salesDocuments, statuses } = makeSut();
    const unknown = proforma('1405090201', { customer: null });
    salesDocuments.answers(unknown);
    salesDocuments.holdsInvoices({ ...INVOICE_10800, customer: null });
    await statuses.save(recordOf(unknown));

    const page = await sut.execute(QUERY);

    expect(page.openProformas).toEqual([]);
    expect(page.flags).toEqual(['no-detail-code']);
  });

  it('opens a removed agreement whose invoice is gone, with nothing to do on it', async () => {
    const { sut, agreements, salesDocuments } = makeSut();
    agreements.holds(invoiceWithTermsRemoved());
    salesDocuments.holdsInvoices();

    expect(await sut.execute(QUERY)).toMatchObject({
      invoice: null,
      status: 'without-terms',
      version: 2,
      canSaveTerms: false,
      canRemoveTerms: false,
    });
  });

  it('opens an invoice wholly linked since its terms: they can be removed, not saved', async () => {
    const { sut, agreements, salesDocuments } = makeSut();
    agreements.holds(invoiceWithTerms());
    salesDocuments.holdsInvoices({ ...INVOICE_10800, amount: 0n });

    expect(await sut.execute(QUERY)).toMatchObject({
      flags: ['invoice-mismatch'],
      canSaveTerms: false,
      canRemoveTerms: true,
    });
  });

  it.each([
    ['gone', []],
    ['wholly linked', [{ ...INVOICE_10800, amount: 0n }]],
    [
      'before the start date',
      [{ ...INVOICE_10800, date: CalendarDate.fromString('2026-10-22') }],
    ],
  ])('finds no invoice %s without a history', async (_, invoices) => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.holdsInvoices(...invoices);

    await expect(sut.execute(QUERY)).rejects.toBeInstanceOf(
      SalesInvoiceNotFound,
    );
  });
});
