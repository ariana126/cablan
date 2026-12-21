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
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import { StubDisplayNameProvider } from '@finance/application/support/stub-display-name-provider';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { InvoiceConverted } from '@finance/domain/events/invoice-converted.event';
import { InvoiceAmountChanged } from '@finance/domain/exceptions/invoice-amount-changed.exception';
import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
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
  const unitOfWork = new ImmediateUnitOfWork();
  const sut = new ConvertInvoiceHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    statuses,
    accounts,
    new StubDisplayNameProvider().name(FARHADI, 'فرهادی'),
    new FixedClock(NOW),
    unitOfWork,
  );
  return { sut, accounts, unitOfWork, statuses, salesDocuments };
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
): Promise<ConvertInvoiceCommand> {
  const proposal = (await statuses.find('ref-1'))!.proposeConversion(
    INVOICE_10347,
    CONVERSION_PROFORMA,
  );
  const command = asProposed();
  return new ConvertInvoiceCommand(
    command.reference,
    command.invoiceReference,
    command.expectedVersion,
    command.expectedInvoiceAmount,
    null,
    {
      firm: command.request.firm,
      shrinks: proposal.shrinks.map((row) => ({
        obligationId: row.obligationId,
        shrink: row.shrink,
        remainderDueDate: row.remainderDueDate,
      })),
    },
    FARHADI,
  );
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
      other.close('approved', 'دلیل', {
        proforma: CONVERSION_PROFORMA,
        by: { userId: 'user-0', name: 'یاشار' },
        at: NOW,
        settled: SettledObligations.none(),
      });
      return other;
    });

    await expect(sut.execute(command)).rejects.toBeInstanceOf(ProformaChanged);
  });
});
