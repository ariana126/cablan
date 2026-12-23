import {
  customerLockKey,
  invoiceLockKey,
} from '@finance/application/service/customer-lock';
import {
  CUSTOMER_CODE,
  CUSTOMER_NAME,
} from '@finance/application/support/account-fixtures';
import {
  ACCOUNT_NOW,
  accountHandler,
  accountWriteSources,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import {
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';
import {
  convertedProforma,
  decide,
  decidingAll,
  RETURN_7811,
} from '@finance/application/support/return-fixtures';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { ReturnDecisionUndone } from '@finance/domain/events/return-decision-undone.event';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { ReasonRequired } from '@finance/domain/exceptions/reason-required.exception';
import { ReturnDecisionNotFound } from '@finance/domain/exceptions/return-decision-not-found.exception';
import { ReturnedForecastConverted } from '@finance/domain/exceptions/returned-forecast-converted.exception';
import { SettlementAlreadyUndone } from '@finance/domain/exceptions/settlement-already-undone.exception';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { SettledObligations } from '@finance/domain/value/settled-obligations';

import { UndoReturnCommand } from './undo-return.command';
import { UndoReturnHandler } from './undo-return.handler';

const BEFORE = new Date('2026-12-24T06:30:00.000Z');
const BY = { userId: 'user-0', name: 'یاشار' };

/** Return 7811 decided (account version 1), 20,000,000 back in the pro-forma's forecast (version 5) unless `withoutForecast`. */
async function makeSut(withoutForecast = false) {
  const fakes = accountWriteSources();
  fakes.salesDocuments.holdsReturns(RETURN_7811);
  const record = convertedProforma(BEFORE);
  const account = CustomerAccount.opened(CUSTOMER_CODE);
  const dueDate = CalendarDate.fromString('2027-03-10');
  const decision = decide(
    account,
    RETURN_7811,
    record,
    decidingAll(
      record,
      withoutForecast
        ? null
        : { amount: 20_000_000n, date: dueDate, expectedProformaVersion: 4 },
    ),
    BEFORE,
  );
  if (!withoutForecast) {
    record.putBackIntoForecast(
      4,
      {
        decisionId: decision.id,
        returnNumber: '7811',
        amount: 20_000_000n,
        dueDate,
      },
      { by: BY, at: BEFORE },
    );
  }
  await fakes.statuses.save(record);
  fakes.accounts.holds(account);
  return {
    sut: accountHandler(UndoReturnHandler, fakes),
    decisionId: decision.id,
    ...fakes,
  };
}

function undoing(
  decisionId: string,
  overrides: {
    version?: number;
    proformaVersion?: number | null;
    reason?: string | null;
  } = {},
) {
  return new UndoReturnCommand(
    CUSTOMER_CODE,
    overrides.version ?? 1,
    decisionId,
    overrides.proformaVersion === undefined ? 5 : overrides.proformaVersion,
    overrides.reason === undefined ? 'کالا برنگشت' : overrides.reason,
    KARIMI,
  );
}

describe('UndoReturnHandler', () => {
  it('undoes the decision and takes its forecast out, holding the customer’s and the invoice’s locks', async () => {
    const { sut, decisionId, accounts, statuses, unitOfWork } = await makeSut();

    await sut.execute(undoing(decisionId));

    const account = await accounts.find(CUSTOMER_CODE);
    const record = await statuses.find('ref-1');
    expect(account?.creditBalance()).toBe(0n);
    expect(account?.activeSettlements()).toEqual([]);
    expect(record?.version()).toBe(6);
    expect(record?.obligations().at(-1)).toMatchObject({
      outReason: 'return-undone',
      returnDecisionId: decisionId,
    });
    expect(unitOfWork.lockKeysTaken()).toEqual([
      customerLockKey(CUSTOMER_CODE),
      invoiceLockKey('inv-10347'),
    ]);
  });

  it('works once the sales data holds neither the return nor its pro-forma', async () => {
    const { sut, decisionId, accounts, statuses, salesDocuments } =
      await makeSut();
    salesDocuments.holdsReturns();
    salesDocuments.answers();

    await sut.execute(undoing(decisionId));

    const [event] = accounts.dispatched as ReturnDecisionUndone[];
    expect(event).toBeInstanceOf(ReturnDecisionUndone);
    expect(event).toMatchObject({
      customerName: null,
      reason: 'کالا برنگشت',
      salesReturn: {
        reference: 'ret-7811',
        number: null,
        invoiceReference: 'inv-10347',
        invoiceNumber: null,
      },
    });
    const stored = await statuses.find('ref-1');
    expect(stored?.version()).toBe(6);
  });

  it('names the customer by the return when nothing else does', async () => {
    const { sut, decisionId, accounts, salesDocuments } = await makeSut();
    salesDocuments.answers();

    await sut.execute(undoing(decisionId));

    expect(accounts.dispatched[0]).toMatchObject({
      customerName: CUSTOMER_NAME,
      salesReturn: { number: '7811', invoiceNumber: '10347' },
    });
  });

  it('writes nothing on the pro-forma, and needs no version of it, when nothing went back into forecast', async () => {
    const { sut, decisionId, accounts, statuses } = await makeSut(true);
    const saves = statuses.saves;

    await sut.execute(undoing(decisionId, { proformaVersion: null }));

    expect(accounts.saves).toBe(1);
    expect(statuses.saves).toBe(saves);
  });

  it.each([
    ['the account’s version', { version: 2 }, CustomerAccountChanged],
    ['the pro-forma’s version', { proformaVersion: 4 }, ProformaChanged],
    [
      'the pro-forma’s version, not sent',
      { proformaVersion: null },
      ProformaChanged,
    ],
    ['a missing reason', { reason: '  ' }, ReasonRequired],
  ])('refuses %s, saving nothing', async (_case, overrides, refusal) => {
    const { sut, decisionId, accounts, statuses } = await makeSut();
    const saves = statuses.saves;

    await expect(
      sut.execute(undoing(decisionId, overrides)),
    ).rejects.toBeInstanceOf(refusal);
    expect([accounts.saves, statuses.saves]).toEqual([0, saves]);
  });

  it('finds no decision the account does not have, and none twice', async () => {
    const { sut, decisionId } = await makeSut();

    await expect(sut.execute(undoing('nothing'))).rejects.toBeInstanceOf(
      ReturnDecisionNotFound,
    );
    await sut.execute(undoing(decisionId));
    await expect(
      sut.execute(undoing(decisionId, { version: 2, proformaVersion: 6 })),
    ).rejects.toBeInstanceOf(SettlementAlreadyUndone);
  });

  it('refuses once an invoice was converted from what it put back', async () => {
    const { sut, decisionId, statuses } = await makeSut();
    const record = (await statuses.find('ref-1'))!;
    const last = linkedInvoice('10500', 100_000_000n);
    const proposal = record.proposeConversion(last, CONVERSION_PROFORMA);
    record.convertInvoice(
      5,
      last,
      last.amountForProforma,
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
        by: BY,
        at: ACCOUNT_NOW,
        settled: SettledObligations.none(),
        invoicesWithDecidedReturns: null,
      },
    );
    await statuses.save(record);

    await expect(
      sut.execute(undoing(decisionId, { proformaVersion: 6 })),
    ).rejects.toBeInstanceOf(ReturnedForecastConverted);
  });
});
