import { ProformaNotFound } from '@finance/application/exceptions';
import { customerLockKey } from '@finance/application/service/customer-lock';
import {
  accountSettling,
  prepaymentOf,
} from '@finance/application/support/account-fixtures';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
} from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import { StubDisplayNameProvider } from '@finance/application/support/stub-display-name-provider';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { ProformaApproved } from '@finance/domain/events/proforma-approved.event';
import { ProformaVoided } from '@finance/domain/events/proforma-voided.event';
import { ObligationSettled } from '@finance/domain/exceptions/obligation-settled.exception';
import { ProformaExpired } from '@finance/domain/exceptions/proforma-expired.exception';
import { ProformaMoveNotAllowed } from '@finance/domain/exceptions/proforma-move-not-allowed.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import { ReasonRequired } from '@finance/domain/exceptions/reason-required.exception';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { Identity } from '@framework/domain';

import { MoveProformaCommand } from './move-proforma.command';
import { MoveProformaHandler } from './move-proforma.handler';

const NOW = new Date('2026-12-20T06:30:00.000Z'); // 10:00 in Tehran
const KARIMI = Identity.fromString('00000000-0000-4000-8000-000000000008');
const FARHADI = Identity.fromString('00000000-0000-4000-8000-000000000009');

function proforma(overrides: Partial<ProformaSummary> = {}): ProformaSummary {
  return {
    reference: 'ref-1',
    number: '1405091401',
    date: CalendarDate.fromString('2026-12-05'),
    validUntil: CalendarDate.fromString('2026-12-31'),
    customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
    finalAmount: 168_520_000n,
    paymentTerms: { method: null, description: null },
    ...overrides,
  };
}

function makeSut() {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(proforma());
  const statuses = new InMemoryProformaStatusRepository();
  const accounts = new InMemoryCustomerAccountRepository();
  const unitOfWork = new ImmediateUnitOfWork();
  const sut = new MoveProformaHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    statuses,
    accounts,
    new StubDisplayNameProvider().name(KARIMI, 'کریمی').name(FARHADI, 'فرهادی'),
    new FixedClock(NOW),
    unitOfWork,
  );
  return { sut, accounts, unitOfWork, salesDocuments, statuses };
}

function approve(
  expected = 'awaiting',
  approvalDate: string | null = null,
  by = KARIMI,
): MoveProformaCommand {
  return new MoveProformaCommand(
    'ref-1',
    'approve',
    expected as never,
    null,
    approvalDate === null ? null : CalendarDate.fromString(approvalDate),
    by,
  );
}

function withReason(
  move: 'step-back' | 'void' | 'close' | 'reopen',
  expected: string,
  reason: string | null,
  by = KARIMI,
): MoveProformaCommand {
  return new MoveProformaCommand(
    'ref-1',
    move,
    expected as never,
    reason,
    null,
    by,
  );
}

describe('MoveProformaHandler', () => {
  it('approves an untouched pro-forma, saving one move by the actor as named now', async () => {
    const { sut, statuses } = makeSut();

    await sut.execute(approve('awaiting', '2026-12-18'));

    const saved = await statuses.find('ref-1');
    expect(saved?.status()).toBe('approved');
    expect(saved?.approvalDate()?.asString()).toBe('2026-12-18');
    expect(saved?.moves()).toEqual([
      expect.objectContaining({
        move: 'approve',
        by: { userId: KARIMI.asString(), name: 'کریمی' },
        at: NOW,
      }),
    ]);
    expect(statuses.dispatched).toEqual([expect.any(ProformaApproved)]);
  });

  it('carries the pro-forma as the sales data has it now into the event', async () => {
    const { sut, statuses, salesDocuments } = makeSut();
    salesDocuments.answers(proforma({ number: '1405091499', customer: null }));

    await sut.execute(withReason('void', 'awaiting', 'دلیل'));

    expect(statuses.dispatched).toEqual([
      expect.objectContaining({
        number: '1405091499',
        customerName: null,
      }),
    ]);
    expect(statuses.dispatched[0]).toBeInstanceOf(ProformaVoided);
  });

  it('runs every move on the same record, step back to reopen', async () => {
    const { sut, statuses } = makeSut();

    await sut.execute(approve());
    await sut.execute(withReason('step-back', 'approved', 'دلیل'));
    await sut.execute(approve());
    await sut.execute(withReason('close', 'approved', 'تسویه'));
    await sut.execute(withReason('reopen', 'closed', 'اشتباه'));
    await sut.execute(withReason('void', 'approved', 'انصراف'));

    const saved = await statuses.find('ref-1');
    expect(saved?.status()).toBe('void');
    expect(saved?.moves().map((each) => each.move)).toEqual([
      'approve',
      'step-back',
      'approve',
      'close',
      'reopen',
      'void',
    ]);
  });

  it('refuses a reference the sales data does not have, before anything else', async () => {
    const { sut, statuses } = makeSut();

    await expect(
      sut.execute(
        new MoveProformaCommand(
          'ref-unknown',
          'close',
          'void',
          null,
          null,
          KARIMI,
        ),
      ),
    ).rejects.toBeInstanceOf(ProformaNotFound);
    expect(statuses.saves).toBe(0);
  });

  it('refuses a pro-forma dated before the start date as not found', async () => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.answers(
      proforma({ date: CalendarDate.fromString('2026-10-22') }),
    );

    await expect(sut.execute(approve())).rejects.toBeInstanceOf(
      ProformaNotFound,
    );
  });

  it('refuses a move when the status the user saw is not the current one', async () => {
    const { sut, statuses } = makeSut();
    await sut.execute(approve());
    await sut.execute(withReason('step-back', 'approved', 'دلیل', KARIMI));

    await expect(
      sut.execute(withReason('void', 'approved', 'دلیل', FARHADI)),
    ).rejects.toBeInstanceOf(ProformaStatusChanged);
    expect(statuses.saves).toBe(2);
  });

  it('refuses a move the current status does not allow', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(withReason('close', 'awaiting', 'دلیل')),
    ).rejects.toBeInstanceOf(ProformaMoveNotAllowed);
  });

  it('refuses a move without a reason', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(withReason('void', 'awaiting', '  ')),
    ).rejects.toBeInstanceOf(ReasonRequired);
  });

  it('refuses approving an expired pro-forma, saving nothing', async () => {
    const { sut, salesDocuments, statuses } = makeSut();
    salesDocuments.answers(
      proforma({ validUntil: CalendarDate.fromString('2026-12-19') }),
    );

    await expect(sut.execute(approve())).rejects.toBeInstanceOf(
      ProformaExpired,
    );
    expect(statuses.saves).toBe(0);
  });

  it('keeps the record under the key the sales data answers with, not the one asked for', async () => {
    const { sut, salesDocuments, statuses } = makeSut();
    salesDocuments.resolvesAlias('ref-1 ', 'ref-1');

    await sut.execute(
      new MoveProformaCommand(
        'ref-1 ',
        'void',
        'awaiting',
        'دلیل',
        null,
        KARIMI,
      ),
    );
    await sut.execute(withReason('reopen', 'void', 'دلیل'));

    expect(await statuses.find('ref-1 ')).toBeNull();
    const record = await statuses.find('ref-1');
    expect(record?.status()).toBe('awaiting');
    expect(record?.moves().map((move) => move.move)).toEqual([
      'void',
      'reopen',
    ]);
    expect(statuses.dispatched[0]).toEqual(
      expect.objectContaining({ reference: 'ref-1' }),
    );
  });
});

async function settledSut() {
  const made = makeSut();
  made.salesDocuments.answers(CONVERSION_PROFORMA);
  const record = approvedWithBrdTerms(NOW);
  await made.statuses.save(record);
  made.accounts.holds(accountSettling(prepaymentOf(record), 1_000_000n, NOW));
  return made;
}

describe('MoveProformaHandler with settled obligations (area 4)', () => {
  it('refuses a void while an obligation is settled, naming it, saving nothing', async () => {
    const { sut, statuses } = await settledSut();
    const saves = statuses.saves;

    const refusal = await sut
      .execute(withReason('void', 'approved', 'انصراف مشتری'))
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ObligationSettled);
    expect((refusal as ObligationSettled).titles).toEqual(['پیش‌پرداخت']);
    expect(statuses.saves).toBe(saves);
  });

  it('closes a pro-forma with a settled obligation', async () => {
    const { sut, statuses } = await settledSut();

    await sut.execute(withReason('close', 'approved', 'تحویل کامل'));

    const record = await statuses.find('ref-1');
    expect(record?.status()).toBe('closed');
  });

  it.each(['step-back', 'void'] as const)(
    'takes the lock of the pro-forma’s customer for a %s',
    async (move) => {
      const { sut, salesDocuments, statuses, unitOfWork } = makeSut();
      salesDocuments.answers(CONVERSION_PROFORMA);
      await statuses.save(approvedWithBrdTerms(NOW));

      await sut.execute(withReason(move, 'approved', 'دلیل'));

      expect(unitOfWork.lockKeysTaken()).toEqual([customerLockKey('02/1/002')]);
    },
  );

  it('takes no customer lock for an approval', async () => {
    const { sut, unitOfWork } = makeSut();

    await sut.execute(approve('awaiting', '2026-12-18'));

    expect(unitOfWork.lockKeysTaken()).toEqual([]);
  });

  it('takes no lock for a pro-forma with no detail code', async () => {
    const { sut, salesDocuments, unitOfWork } = makeSut();
    salesDocuments.answers(proforma({ customer: null }));
    await sut.execute(approve('awaiting', '2026-12-18'));

    await sut.execute(withReason('void', 'approved', 'دلیل'));

    expect(unitOfWork.lockKeysTaken()).toEqual([]);
  });
});
