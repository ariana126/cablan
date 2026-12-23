import { ProformaNotFound } from '@finance/application/exceptions';
import { customerLockKey } from '@finance/application/service/customer-lock';
import { accountSettling } from '@finance/application/support/account-fixtures';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import { invoiceWithTerms } from '@finance/application/support/invoice-fixtures';
import {
  accountWithCreditOnlyReturn,
  RETURN_7790,
  RETURN_7811,
} from '@finance/application/support/return-fixtures';
import { StubDisplayNameProvider } from '@finance/application/support/stub-display-name-provider';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { ConversionUndone } from '@finance/domain/events/conversion-undone.event';
import { InvoiceConversionNotFound } from '@finance/domain/exceptions/invoice-conversion-not-found.exception';
import { InvoiceReturnDecided } from '@finance/domain/exceptions/invoice-return-decided.exception';
import { ObligationSettled } from '@finance/domain/exceptions/obligation-settled.exception';
import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { Identity } from '@framework/domain';

import { UndoConversionCommand } from './undo-conversion.command';
import { UndoConversionHandler } from './undo-conversion.handler';

const NOW = new Date('2026-12-31T06:30:00.000Z');
const FARHADI = Identity.fromString('00000000-0000-4000-8000-000000000007');
const INVOICE_10347 = linkedInvoice('10347', 20_000_000n);

async function makeSut() {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(CONVERSION_PROFORMA);
  salesDocuments.links(INVOICE_10347);
  const statuses = new InMemoryProformaStatusRepository();
  const record = approvedWithBrdTerms(NOW);
  const proposal = record.proposeConversion(INVOICE_10347, CONVERSION_PROFORMA);
  record.convertInvoice(
    3,
    INVOICE_10347,
    20_000_000n,
    {
      firm: proposal.firm,
      shrinks: proposal.shrinks.map((row) => ({
        obligationId: row.obligationId,
        shrink: row.shrink,
        remainderDueDate: row.remainderDueDate,
      })),
    },
    null,
    {
      proforma: CONVERSION_PROFORMA,
      by: { userId: 'u', name: 'یاشار' },
      at: NOW,
      settled: SettledObligations.none(),
      invoicesWithDecidedReturns: new Set<string>(),
    },
  );
  await statuses.save(record);
  statuses.dispatched.length = 0;
  const accounts = new InMemoryCustomerAccountRepository();
  const unitOfWork = new ImmediateUnitOfWork();
  const sut = new UndoConversionHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    statuses,
    accounts,
    accounts,
    new StubDisplayNameProvider().name(FARHADI, 'فرهادی'),
    new FixedClock(NOW),
    unitOfWork,
  );
  return { sut, accounts, unitOfWork, statuses, salesDocuments };
}

function undo(
  invoiceReference = 'inv-10347',
  expectedVersion = 4,
  reference = 'ref-1',
): UndoConversionCommand {
  return new UndoConversionCommand(
    reference,
    invoiceReference,
    expectedVersion,
    'مبلغ فاکتور در نوسا اصلاح می شود',
    FARHADI,
  );
}

describe('UndoConversionHandler', () => {
  it('undoes the conversion, naming the invoice by its number now', async () => {
    const { sut, statuses } = await makeSut();

    await sut.execute(undo());

    const saved = await statuses.find('ref-1');
    expect(saved?.activeConversions()).toEqual([]);
    expect(saved?.moves().at(-1)).toMatchObject({
      move: 'undo-conversion',
      by: { userId: FARHADI.asString(), name: 'فرهادی' },
    });
    expect(statuses.dispatched).toEqual([
      expect.objectContaining({ invoiceNumber: '10347' }),
    ]);
    expect(statuses.dispatched[0]).toBeInstanceOf(ConversionUndone);
  });

  it('undoes a conversion whose invoice the sales data no longer links, its number unknown', async () => {
    const { sut, statuses, salesDocuments } = await makeSut();
    salesDocuments.links();

    await sut.execute(undo());

    expect(statuses.dispatched).toEqual([
      expect.objectContaining({ invoiceNumber: null }),
    ]);
  });

  it('refuses while a return of the invoice is decided, reading that under the lock', async () => {
    const { sut, accounts, statuses, unitOfWork } = await makeSut();
    let readUnderLock = false;
    jest.spyOn(accounts, 'invoicesDecided').mockImplementation((_on, asked) => {
      readUnderLock = unitOfWork.isOpen();
      return Promise.resolve(new Set(asked));
    });

    await expect(sut.execute(undo())).rejects.toBeInstanceOf(
      InvoiceReturnDecided,
    );
    expect(readUnderLock).toBe(true);
    expect(statuses.dispatched).toEqual([]);
  });

  it('undoes the conversion while a return of the invoice’s own part, behind no pro-forma, is decided', async () => {
    const { sut, accounts, statuses } = await makeSut();
    accounts.holds(
      accountWithCreditOnlyReturn(invoiceWithTerms(), NOW, {
        ...RETURN_7790,
        invoice: RETURN_7811.invoice,
      }),
    );

    await sut.execute(undo());

    const saved = await statuses.find('ref-1');
    expect(saved?.activeConversions()).toEqual([]);
  });

  it('refuses a pro-forma not in the sales data', async () => {
    const { sut } = await makeSut();

    await expect(
      sut.execute(undo('inv-10347', 4, 'ref-9')),
    ).rejects.toBeInstanceOf(ProformaNotFound);
  });

  it('refuses an invoice with no active conversion', async () => {
    const { sut } = await makeSut();

    await expect(sut.execute(undo('inv-10412'))).rejects.toBeInstanceOf(
      InvoiceConversionNotFound,
    );
  });

  it('refuses a stale version', async () => {
    const { sut } = await makeSut();

    await expect(sut.execute(undo('inv-10347', 3))).rejects.toBeInstanceOf(
      ProformaChanged,
    );
  });
});

describe('UndoConversionHandler with settled obligations (area 4)', () => {
  it('refuses an undo while one of its firm obligations is settled, naming it by its invoice', async () => {
    const { sut, statuses, accounts } = await makeSut();
    const record = (await statuses.find('ref-1'))!;
    const firm = record
      .obligations()
      .find((each) => each.isActive() && each.isFromConversion())!;
    accounts.holds(accountSettling(firm, 1_000_000n, NOW));
    const saves = statuses.saves;

    const refusal = await sut.execute(undo()).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ObligationSettled);
    expect((refusal as ObligationSettled).titles).toEqual([
      `${firm.termTitle} فاکتور 10347`,
    ]);
    expect(statuses.saves).toBe(saves);
  });

  it('takes the lock of the pro-forma’s customer', async () => {
    const { sut, unitOfWork } = await makeSut();

    await sut.execute(undo());

    expect(unitOfWork.lockKeysTaken()).toEqual([customerLockKey('02/1/002')]);
  });
});
