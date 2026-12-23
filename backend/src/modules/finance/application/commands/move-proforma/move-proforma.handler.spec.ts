import { ProformaNotFound } from '@finance/application/exceptions';
import { customerLockKey } from '@finance/application/service/customer-lock';
import {
  accountSettling,
  bounced,
  cheque,
  CUSTOMER_CODE,
  deposit,
  prepaymentOf,
} from '@finance/application/support/account-fixtures';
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
import { ProformaApproved } from '@finance/domain/events/proforma-approved.event';
import { ProformaMoneyFreed } from '@finance/domain/events/proforma-money-freed.event';
import { ProformaVoided } from '@finance/domain/events/proforma-voided.event';
import { ReleaseUndone } from '@finance/domain/events/release-undone.event';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { ObligationSettled } from '@finance/domain/exceptions/obligation-settled.exception';
import { ProformaChequeBounced } from '@finance/domain/exceptions/proforma-cheque-bounced.exception';
import { ProformaEndingChanged } from '@finance/domain/exceptions/proforma-ending-changed.exception';
import { ProformaExpired } from '@finance/domain/exceptions/proforma-expired.exception';
import { ProformaHasUnconvertedInvoices } from '@finance/domain/exceptions/proforma-has-unconverted-invoices.exception';
import { ProformaMoveNotAllowed } from '@finance/domain/exceptions/proforma-move-not-allowed.exception';
import { ProformaReplaced } from '@finance/domain/exceptions/proforma-replaced.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import { ReasonRequired } from '@finance/domain/exceptions/reason-required.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { ObligationSource } from '@finance/domain/value/account-amounts';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { ActiveSettlement } from '@finance/domain/value/settled-obligations';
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
    accounts,
    statuses,
    new StubDisplayNameProvider().name(KARIMI, 'کریمی').name(FARHADI, 'فرهادی'),
    new FixedClock(NOW),
    unitOfWork,
  );
  salesDocuments.refusesReadsWhile(() => unitOfWork.isOpen());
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
  amounts: { toCredit: bigint; released: bigint } | undefined = undefined,
): MoveProformaCommand {
  return new MoveProformaCommand(
    'ref-1',
    move,
    expected as never,
    reason,
    null,
    by,
    amounts,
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
  it('refuses a step back while an obligation is settled, naming it, saving nothing', async () => {
    const { sut, salesDocuments, statuses } = await settledSut();
    // The refusal is titled once the lock is gone.
    salesDocuments.links();
    const saves = statuses.saves;

    const refusal = await sut
      .execute(withReason('step-back', 'approved', 'انصراف مشتری'))
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ObligationSettled);
    expect((refusal as ObligationSettled).titles).toEqual(['پیش‌پرداخت']);
    expect(statuses.saves).toBe(saves);
  });

  it.each(['step-back', 'void', 'close'] as const)(
    'takes the lock of the pro-forma’s customer for a %s',
    async (move) => {
      const { sut, salesDocuments, statuses, unitOfWork } = makeSut();
      salesDocuments.answers(CONVERSION_PROFORMA);
      await statuses.save(approvedWithBrdTerms(NOW));

      await sut.execute(
        withReason(move, 'approved', 'دلیل', KARIMI, {
          toCredit: 0n,
          released: move === 'close' ? 30_000_000n : 0n,
        }),
      );

      expect(unitOfWork.lockKeysTaken()).toEqual([customerLockKey('02/1/002')]);
    },
  );

  it('takes the lock of the pro-forma’s customer for a reopening', async () => {
    const { sut, salesDocuments, statuses, unitOfWork } = makeSut();
    salesDocuments.answers(CONVERSION_PROFORMA);
    await statuses.save(approvedWithBrdTerms(NOW));
    await sut.execute(withReason('void', 'approved', 'دلیل'));

    await sut.execute(withReason('reopen', 'void', 'دلیل'));

    expect(unitOfWork.lockKeysTaken()).toEqual([
      customerLockKey('02/1/002'),
      customerLockKey('02/1/002'),
    ]);
  });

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

/** The BRD's pro-forma, 20,000,000 of its prepayment of 30,000,000 paid by receipt 520. */
async function paidSut(receipt = deposit('520', 20_000_000n)) {
  const made = makeSut();
  made.salesDocuments.answers(CONVERSION_PROFORMA);
  made.salesDocuments.receives(receipt);
  const record = approvedWithBrdTerms(NOW);
  await made.statuses.save(record);
  made.accounts.holds(
    accountSettling(
      prepaymentOf(record),
      20_000_000n,
      NOW,
      CUSTOMER_CODE,
      undefined,
      receipt,
    ),
  );
  return { ...made, record };
}

type Paid = Awaited<ReturnType<typeof paidSut>>;

function ending(
  move: 'void' | 'close',
  toCredit: bigint,
  released: bigint,
  reason: string | null = 'انصراف مشتری',
) {
  return withReason(move, 'approved', reason, KARIMI, { toCredit, released });
}

/** Nothing was written on either record since `saves` were counted. */
function savesOf({ statuses, accounts }: Paid) {
  return [statuses.saves, accounts.saves];
}

describe('MoveProformaHandler ending a paid pro-forma (area 7b)', () => {
  it('voids it and gives what paid it back as credit, on both records', async () => {
    const { sut, statuses, accounts } = await paidSut();

    await sut.execute(ending('void', 20_000_000n, 0n));

    const saved = await statuses.find('ref-1');
    expect([saved?.status(), saved?.version()]).toEqual(['void', 4]);
    const account = await accounts.find(CUSTOMER_CODE);
    expect([account?.version(), account?.creditBalance()]).toEqual([
      2,
      20_000_000n,
    ]);
    expect(accounts.dispatched).toEqual([
      expect.objectContaining({
        detailCode: CUSTOMER_CODE,
        customerName: 'الکتریک پارس',
        reason: 'انصراف مشتری',
        proforma: { reference: 'ref-1', number: '1405090801' },
        credit: '20000000',
        released: null,
      }),
    ]);
    expect(accounts.dispatched[0]).toBeInstanceOf(ProformaMoneyFreed);
  });

  it('closes it, releasing the prepayment no invoice used and freeing what paid it', async () => {
    const { sut, statuses, accounts, record } = await paidSut();

    await sut.execute(ending('close', 20_000_000n, 30_000_000n));

    const saved = await statuses.find('ref-1');
    expect(saved?.status()).toBe('closed');
    const account = await accounts.find(CUSTOMER_CODE);
    expect(account?.creditBalance()).toBe(20_000_000n);
    expect(
      account
        ?.settlements()
        .filter((each) => each.active)
        .map(({ kind, amount, obligation }) => [
          kind,
          amount,
          obligation?.obligationId ?? null,
        ]),
    ).toEqual([
      ['credit-move', 20_000_000n, null],
      ['release', 30_000_000n, prepaymentOf(record).id.asString()],
    ]);
  });

  it('opens the customer’s account to release a prepayment nothing paid', async () => {
    const { sut, salesDocuments, statuses, accounts } = makeSut();
    salesDocuments.answers(CONVERSION_PROFORMA);
    await statuses.save(approvedWithBrdTerms(NOW));

    await sut.execute(ending('close', 0n, 30_000_000n));

    const account = await accounts.find(CUSTOMER_CODE);
    expect([account?.version(), account?.creditBalance()]).toEqual([1, 0n]);
  });

  it('writes no account when there is nothing to free', async () => {
    const { sut, salesDocuments, statuses, accounts } = makeSut();
    salesDocuments.answers(CONVERSION_PROFORMA);
    await statuses.save(approvedWithBrdTerms(NOW));

    await sut.execute(withReason('void', 'approved', 'انصراف'));

    const saved = await statuses.find('ref-1');
    expect(saved?.status()).toBe('void');
    expect(accounts.saves).toBe(0);
    expect(salesDocuments.receiptReads).toBe(0);
  });

  it.each([
    ['void', 0n, 0n],
    ['void', 19_999_999n, 0n],
    ['void', 20_000_000n, 1n],
    ['close', 20_000_000n, 0n],
    ['close', 0n, 30_000_000n],
  ] as const)(
    'refuses a %s shown as %d to credit and %d released, saving nothing',
    async (move, toCredit, released) => {
      const made = await paidSut();
      const before = savesOf(made);

      await expect(
        made.sut.execute(ending(move, toCredit, released)),
      ).rejects.toBeInstanceOf(ProformaEndingChanged);
      expect(savesOf(made)).toEqual(before);
    },
  );

  it('refuses when a body names no amounts but something is freed', async () => {
    const made = await paidSut();

    await expect(
      made.sut.execute(withReason('void', 'approved', 'انصراف')),
    ).rejects.toBeInstanceOf(ProformaEndingChanged);
  });

  it('refuses a payment made since from a receipt it did not read, even of the amount shown', async () => {
    const made = await paidSut();
    const { sut, salesDocuments, unitOfWork, accounts, record } = made;
    const late = deposit('530', 20_000_000n);
    salesDocuments.receives(deposit('520', 20_000_000n), late);
    // The other write commits once this one holds the lock.
    const activeOn = accounts.activeOn.bind(accounts) as (
      sources: readonly ObligationSource[],
    ) => Promise<ActiveSettlement[]>;
    jest.spyOn(accounts, 'activeOn').mockImplementation((sources) => {
      if (unitOfWork.isOpen()) {
        accounts.holds(
          accountSettling(
            prepaymentOf(record),
            20_000_000n,
            NOW,
            CUSTOMER_CODE,
            undefined,
            late,
          ),
        );
      }
      return activeOn(sources);
    });
    const before = savesOf(made);

    await expect(
      sut.execute(ending('void', 20_000_000n, 0n)),
    ).rejects.toBeInstanceOf(ProformaEndingChanged);
    expect(savesOf(made)).toEqual(before);
  });

  it('is refused by the reason before the blocker, and by the blocker before the amounts', async () => {
    const { sut, salesDocuments } = await paidSut();
    salesDocuments.links(linkedInvoice('10348', 5_000_000n));

    await expect(
      sut.execute(ending('void', 1n, 0n, ' ')),
    ).rejects.toBeInstanceOf(ReasonRequired);
    await expect(sut.execute(ending('void', 1n, 0n))).rejects.toBeInstanceOf(
      ProformaHasUnconvertedInvoices,
    );
  });

  it('is refused while a cheque it would free is bounced, as the sales data has it now', async () => {
    const receipt = cheque('520', '814202', 20_000_000n);
    const { sut, salesDocuments } = await paidSut(receipt);
    salesDocuments.receives(bounced(receipt));

    await expect(
      sut.execute(ending('void', 20_000_000n, 0n)),
    ).rejects.toBeInstanceOf(ProformaChequeBounced);
  });

  it('is refused when the account moved while it was written, the pro-forma not saved', async () => {
    const { sut, accounts, statuses, record } = await paidSut();
    const saves = statuses.saves;
    accounts.commitsBeforeNextSave(() => {
      const account = accountSettling(prepaymentOf(record), 1n, NOW);
      account.setOpeningCredit(1, 5n, 'مانده قبلی', {
        by: { userId: 'user-9', name: 'فرهادی' },
        at: NOW,
        customerName: null,
      });
      return account;
    });

    await expect(
      sut.execute(ending('void', 20_000_000n, 0n)),
    ).rejects.toBeInstanceOf(CustomerAccountChanged);
    expect(statuses.saves).toBe(saves);
  });
});

describe('MoveProformaHandler reopening (area 7b)', () => {
  it('owes the released prepayment again, leaving the credit', async () => {
    const { sut, statuses, accounts } = await paidSut();
    await sut.execute(ending('close', 20_000_000n, 30_000_000n));

    await sut.execute(withReason('reopen', 'closed', 'ادامه سفارش'));

    const saved = await statuses.find('ref-1');
    expect(saved?.status()).toBe('approved');
    const account = await accounts.find(CUSTOMER_CODE);
    expect([account?.version(), account?.creditBalance()]).toEqual([
      3,
      20_000_000n,
    ]);
    expect(account?.activeSettlements().map((each) => each.kind)).toEqual([
      'credit-move',
    ]);
    expect(accounts.dispatched.at(-1)).toBeInstanceOf(ReleaseUndone);
    expect(accounts.dispatched.at(-1)).toMatchObject({
      reason: 'ادامه سفارش',
      proforma: { reference: 'ref-1', number: '1405090801' },
      released: '30000000',
    });
  });

  it('writes no account when nothing was released', async () => {
    const { sut, accounts } = await paidSut();
    await sut.execute(ending('void', 20_000_000n, 0n));
    const saves = accounts.saves;

    await sut.execute(withReason('reopen', 'void', 'ادامه سفارش'));

    expect(accounts.saves).toBe(saves);
  });

  it('undoes them on the account that holds them once the sales data names another customer, both locked', async () => {
    const { sut, salesDocuments, accounts, unitOfWork } = await paidSut();
    await sut.execute(ending('close', 20_000_000n, 30_000_000n));
    salesDocuments.answers({
      ...CONVERSION_PROFORMA,
      customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
    });

    await sut.execute(withReason('reopen', 'closed', 'ادامه سفارش'));

    const account = await accounts.find(CUSTOMER_CODE);
    expect(account?.activeSettlements().map((each) => each.kind)).toEqual([
      'credit-move',
    ]);
    expect(accounts.dispatched.at(-1)).toMatchObject({ customerName: null });
    expect(unitOfWork.lockKeysTaken().slice(1)).toEqual([
      customerLockKey('02/1/001'),
      customerLockKey('02/1/002'),
    ]);
  });

  it('undoes them once the sales data gives it no customer, and can then be ended once it has its own again', async () => {
    const { sut, salesDocuments, accounts, unitOfWork } = await paidSut();
    await sut.execute(ending('close', 20_000_000n, 30_000_000n));
    salesDocuments.answers({ ...CONVERSION_PROFORMA, customer: null });

    await sut.execute(withReason('reopen', 'closed', 'ادامه سفارش'));

    expect(unitOfWork.lockKeysTaken().slice(1)).toEqual([
      customerLockKey(CUSTOMER_CODE),
    ]);
    salesDocuments.answers(CONVERSION_PROFORMA);
    await sut.execute(ending('close', 0n, 30_000_000n));
    const account = await accounts.find(CUSTOMER_CODE);
    expect(account?.creditBalance()).toBe(20_000_000n);
  });

  it('never leaves a release behind: refuses loudly when it can’t undo one, saving nothing', async () => {
    const made = await paidSut();
    const { sut, accounts } = made;
    await sut.execute(ending('close', 20_000_000n, 30_000_000n));
    jest.spyOn(accounts, 'find').mockResolvedValue(null);
    const before = savesOf(made);

    await expect(
      sut.execute(withReason('reopen', 'closed', 'ادامه سفارش')),
    ).rejects.toThrow(/could not undo/);
    expect(savesOf(made)).toEqual(before);
  });

  it('is refused while another pro-forma replaces it, before the reason', async () => {
    const { sut, statuses } = await paidSut();
    await sut.execute(ending('void', 20_000_000n, 0n));
    const next = ProformaStatus.untouched('ref-2');
    next.linkTo(0, 'replacement', 'ref-1', '1405090801', 'تغییر سایز', {
      proforma: { ...CONVERSION_PROFORMA, reference: 'ref-2' },
      by: { userId: 'user-1', name: 'کریمی' },
      at: NOW,
    });
    await statuses.save(next);

    await expect(
      sut.execute(withReason('reopen', 'void', null)),
    ).rejects.toBeInstanceOf(ProformaReplaced);
  });
});
