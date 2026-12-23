import {
  ProformaInvoiceNotFound,
  ProformaNotFound,
} from '@finance/application/exceptions';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryInvoiceAgreementRepository } from '@finance/application/support/in-memory-invoice-agreement-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import { invoiceWithTerms } from '@finance/application/support/invoice-fixtures';
import { StubDisplayNameProvider } from '@finance/application/support/stub-display-name-provider';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { InvoiceConverted } from '@finance/domain/events/invoice-converted.event';
import { InvoiceAmountChanged } from '@finance/domain/exceptions/invoice-amount-changed.exception';
import { InvoiceHasOwnTerms } from '@finance/domain/exceptions/invoice-has-own-terms.exception';
import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { NOTHING_FREED } from '@finance/domain/value/proforma-ending';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { Identity } from '@framework/domain';

import { ConvertInvoiceCommand } from './convert-invoice.command';
import { ConvertInvoiceHandler } from './convert-invoice.handler';

const NOW = new Date('2026-12-31T06:30:00.000Z');
const FARHADI = Identity.fromString('00000000-0000-4000-8000-000000000007');
const INVOICE_10347 = linkedInvoice('10347', 20_000_000n);

async function makeSut() {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(CONVERSION_PROFORMA);
  salesDocuments.links(INVOICE_10347);
  const statuses = new InMemoryProformaStatusRepository();
  await statuses.save(approvedWithBrdTerms(NOW));
  statuses.dispatched.length = 0;
  const accounts = new InMemoryCustomerAccountRepository();
  const agreements = new InMemoryInvoiceAgreementRepository();
  const unitOfWork = new ImmediateUnitOfWork();
  salesDocuments.refusesReadsWhile(() => unitOfWork.isOpen());
  const sut = new ConvertInvoiceHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    statuses,
    accounts,
    agreements,
    statuses,
    new StubDisplayNameProvider().name(FARHADI, 'فرهادی'),
    new FixedClock(NOW),
    unitOfWork,
  );
  return { sut, accounts, agreements, unitOfWork, statuses, salesDocuments };
}

/** The BRD's proposal for invoice 10347, as the dialog sends it back. */
function asProposed(
  overrides: Partial<{
    reference: string;
    invoiceReference: string;
    expectedVersion: number;
    expectedInvoiceAmount: bigint;
  }> = {},
): ConvertInvoiceCommand {
  return new ConvertInvoiceCommand(
    overrides.reference ?? 'ref-1',
    overrides.invoiceReference ?? 'inv-10347',
    overrides.expectedVersion ?? 3,
    overrides.expectedInvoiceAmount ?? 20_000_000n,
    null,
    {
      firm: [
        {
          termPosition: 1,
          amount: 7_000_000n,
          dueDate: CalendarDate.fromString('2027-01-22'),
        },
        {
          termPosition: 2,
          amount: 7_000_000n,
          dueDate: CalendarDate.fromString('2027-02-21'),
        },
      ],
      shrinks: [],
    },
    FARHADI,
  );
}

/** `asProposed()` with the stored record's forecasts shrunk as proposed. */
async function asProposedOn(
  statuses: InMemoryProformaStatusRepository,
  invoice = INVOICE_10347,
): Promise<ConvertInvoiceCommand> {
  const proposal = (await statuses.find('ref-1'))!.proposeConversion(
    invoice,
    CONVERSION_PROFORMA,
  );
  const command = asProposed({
    invoiceReference: invoice.reference,
    expectedInvoiceAmount: invoice.amountForProforma,
  });
  return new ConvertInvoiceCommand(
    command.reference,
    command.invoiceReference,
    command.expectedVersion,
    command.expectedInvoiceAmount,
    null,
    {
      firm: proposal.firm,
      shrinks: proposal.shrinks.map((row) => ({
        obligationId: row.obligationId,
        shrink: row.shrink,
        remainderDueDate: row.remainderDueDate,
      })),
    },
    FARHADI,
  );
}

/** `linked` as the sales data read it while `amount` of it was unlinked. */
function termsOn(linked: LinkedInvoice, amount: bigint) {
  return invoiceWithTerms({
    reference: linked.reference,
    number: linked.number,
    date: linked.date,
    customer: CONVERSION_PROFORMA.customer,
    amount,
    totalAmount: linked.totalAmount,
  });
}

describe('ConvertInvoiceHandler', () => {
  it('converts a linked invoice as proposed, by the actor as named now', async () => {
    const { sut, statuses } = await makeSut();

    await sut.execute(await asProposedOn(statuses));

    const saved = await statuses.find('ref-1');
    expect(saved?.version()).toBe(4);
    expect(saved?.activeConversions()).toHaveLength(1);
    expect(saved?.moves().at(-1)).toMatchObject({
      move: 'convert-invoice',
      by: { userId: FARHADI.asString(), name: 'فرهادی' },
      invoiceReference: 'inv-10347',
    });
    expect(statuses.dispatched).toEqual([expect.any(InvoiceConverted)]);
  });

  it('refuses a pro-forma not in the sales data before the invoice', async () => {
    const { sut } = await makeSut();

    await expect(
      sut.execute(asProposed({ reference: 'ref-9' })),
    ).rejects.toBeInstanceOf(ProformaNotFound);
  });

  it('refuses an invoice the sales data does not link to the pro-forma, before the version', async () => {
    const { sut, statuses } = await makeSut();

    await expect(
      sut.execute(
        asProposed({ invoiceReference: 'inv-10412', expectedVersion: 0 }),
      ),
    ).rejects.toBeInstanceOf(ProformaInvoiceNotFound);
    expect(statuses.saves).toBe(1);
  });

  it('refuses an invoice amount that moved since the proposal', async () => {
    const { sut } = await makeSut();

    await expect(
      sut.execute(asProposed({ expectedInvoiceAmount: 25_000_000n })),
    ).rejects.toBeInstanceOf(InvoiceAmountChanged);
  });

  it('turns a lost race into proforma-changed', async () => {
    const { sut, statuses } = await makeSut();
    const command = await asProposedOn(statuses);
    statuses.commitsBeforeNextSave(() => {
      const other = approvedWithBrdTerms(NOW);
      other.close(
        'approved',
        'دلیل',
        {
          proforma: CONVERSION_PROFORMA,
          by: { userId: 'user-0', name: 'یاشار' },
          at: NOW,
          settled: SettledObligations.none(),
          invoicesWithDecidedReturns: new Set<string>(),
        },
        NOTHING_FREED,
      );
      return other;
    });

    await expect(sut.execute(command)).rejects.toBeInstanceOf(ProformaChanged);
  });

  describe('an invoice with terms of its own (area 3b)', () => {
    it('is refused when its terms cover the part linked now, before the version', async () => {
      const { sut, statuses, agreements } = await makeSut();
      agreements.holds(termsOn(INVOICE_10347, 20_000_000n));

      await expect(
        sut.execute(asProposed({ expectedVersion: 0 })),
      ).rejects.toBeInstanceOf(InvoiceHasOwnTerms);
      expect(statuses.saves).toBe(1);
    });

    it('is converted when its terms cover only the part no pro-forma stands behind', async () => {
      const { sut, statuses, agreements, salesDocuments } = await makeSut();
      const partly = { ...INVOICE_10347, totalAmount: 70_000_000n };
      salesDocuments.links(partly);
      agreements.holds(termsOn(partly, 50_000_000n));

      await sut.execute(await asProposedOn(statuses, partly));

      expect(statuses.saves).toBe(2);
    });

    it('is converted once its terms are removed', async () => {
      const { sut, statuses, agreements } = await makeSut();
      const agreement = termsOn(INVOICE_10347, 20_000_000n);
      agreement.removeTerms(1, 'به پیش‌فاکتور وصل شد', {
        invoice: null,
        by: { userId: 'user-0', name: 'یاشار' },
        at: NOW,
        settled: SettledObligations.none(),
        returnDecided: false,
      });
      agreements.holds(agreement);

      await sut.execute(await asProposedOn(statuses));

      expect(statuses.saves).toBe(2);
    });

    it('linked half to each of two pro-formas, is converted on the first and refused on the second', async () => {
      const { sut, statuses, agreements, salesDocuments } = await makeSut();
      const half = {
        ...linkedInvoice('10900', 50_000_000n),
        totalAmount: 100_000_000n,
      };
      salesDocuments.answers(CONVERSION_PROFORMA, {
        ...CONVERSION_PROFORMA,
        reference: 'ref-2',
      });
      salesDocuments.links(half, { ...half, proformaReference: 'ref-2' });
      agreements.holds(termsOn(half, 50_000_000n));

      await sut.execute(await asProposedOn(statuses, half));

      await expect(
        sut.execute(
          asProposed({ reference: 'ref-2', invoiceReference: 'inv-10900' }),
        ),
      ).rejects.toBeInstanceOf(InvoiceHasOwnTerms);
    });

    it('is converted holding its lock, everything of the sales data read before it', async () => {
      const { sut, statuses, unitOfWork } = await makeSut();

      await sut.execute(await asProposedOn(statuses));

      expect(unitOfWork.lockKeysTaken()).toEqual(['finance:invoice:inv-10347']);
    });
  });
});
