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
import { ProformaTermsChanged } from '@finance/domain/events/proforma-terms-changed.event';
import { ProformaTermsRegistered } from '@finance/domain/events/proforma-terms-registered.event';
import { ObligationSettled } from '@finance/domain/exceptions/obligation-settled.exception';
import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { SettlementTermsExceedFinalAmount } from '@finance/domain/exceptions/settlement-terms-exceed-final-amount.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { NOTHING_FREED } from '@finance/domain/value/proforma-ending';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { SettlementTerm } from '@finance/domain/value/settlement-term';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { Identity } from '@framework/domain';

import { SaveSettlementTermsCommand } from './save-settlement-terms.command';
import { SaveSettlementTermsHandler } from './save-settlement-terms.handler';

// "Today" 1405/09/16 at 10:00 in Tehran.
const NOW = new Date('2026-12-07T06:30:00.000Z');
const FARHADI = Identity.fromString('00000000-0000-4000-8000-000000000009');

function proforma(overrides: Partial<ProformaSummary> = {}): ProformaSummary {
  return {
    reference: 'ref-1',
    number: '1405090801',
    date: CalendarDate.fromString('2026-11-29'),
    validUntil: CalendarDate.fromString('2026-12-11'),
    customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
    finalAmount: 165_920_000n,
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
  const sut = new SaveSettlementTermsHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    statuses,
    accounts,
    new StubDisplayNameProvider().name(FARHADI, 'فرهادی'),
    new FixedClock(NOW),
    unitOfWork,
  );
  return { sut, accounts, unitOfWork, salesDocuments, statuses };
}

function prepayment(percent: number): SettlementTerm {
  return SettlementTerm.of({
    prepayment: true,
    amount: { kind: 'percentage', percent },
    methods: ['cash'],
    due: { basis: 'after-approval', days: 3 },
  });
}

const REST = SettlementTerm.of({
  prepayment: false,
  amount: { kind: 'remainder' },
  methods: ['cheque'],
  due: { basis: 'date', date: CalendarDate.fromString('2027-03-06') },
});

function save(
  expectedVersion: number,
  terms: SettlementTerm[] = [prepayment(30), REST],
  reason: string | null = null,
  reference = 'ref-1',
): SaveSettlementTermsCommand {
  return new SaveSettlementTermsCommand(
    reference,
    expectedVersion,
    reason,
    terms,
    FARHADI,
  );
}

describe('SaveSettlementTermsHandler', () => {
  it('saves the terms of an untouched pro-forma, by the actor as named now', async () => {
    const { sut, statuses } = makeSut();

    await sut.execute(save(0));

    const saved = await statuses.find('ref-1');
    expect(saved?.settlementTerms()?.titles()).toEqual(['پیش‌پرداخت', 'قسط 1']);
    expect(saved?.moves()).toEqual([
      expect.objectContaining({
        move: 'register-terms',
        by: { userId: FARHADI.asString(), name: 'فرهادی' },
        at: NOW,
      }),
    ]);
    expect(statuses.dispatched).toEqual([expect.any(ProformaTermsRegistered)]);
  });

  it('replaces the terms on a later save at the version read', async () => {
    const { sut, statuses } = makeSut();
    await sut.execute(save(0));

    await sut.execute(save(1, [prepayment(40), REST]));

    expect(statuses.dispatched[1]).toBeInstanceOf(ProformaTermsChanged);
    const saved = await statuses.find('ref-1');
    expect(saved?.version()).toBe(2);
  });

  it('refuses a save at a version someone else moved on from, saving nothing', async () => {
    const { sut, statuses } = makeSut();
    await sut.execute(save(0));

    await expect(
      sut.execute(save(0, [prepayment(50), REST])),
    ).rejects.toBeInstanceOf(ProformaChanged);
    expect(statuses.saves).toBe(1);
  });

  it('refuses a save that lost the race to another write as the version changing', async () => {
    const { sut, statuses } = makeSut();
    statuses.commitsBeforeNextSave(() => {
      const other = ProformaStatus.untouched('ref-1');
      other.voidProforma(
        'awaiting',
        'دلیل',
        {
          proforma: proforma(),
          by: { userId: 'u', name: 'کریمی' },
          at: NOW,
          settled: SettledObligations.none(),
          invoicesWithDecidedReturns: new Set<string>(),
        },
        NOTHING_FREED,
      );
      return other;
    });

    await expect(sut.execute(save(0))).rejects.toBeInstanceOf(ProformaChanged);
  });

  it('refuses a reference the sales data does not have, before anything else', async () => {
    const { sut, statuses } = makeSut();

    await expect(
      sut.execute(save(7, [], null, 'ref-unknown')),
    ).rejects.toBeInstanceOf(ProformaNotFound);
    expect(statuses.saves).toBe(0);
  });

  it('measures the terms against the final amount the sales data reads now', async () => {
    const { sut, salesDocuments } = makeSut();
    salesDocuments.answers(proforma({ finalAmount: 100_000_000n }));
    const fixed = SettlementTerm.of({
      prepayment: true,
      amount: { kind: 'fixed', rials: 150_000_000n },
      methods: ['cash'],
      due: { basis: 'after-approval', days: 3 },
    });

    await expect(sut.execute(save(0, [fixed]))).rejects.toBeInstanceOf(
      SettlementTermsExceedFinalAmount,
    );
  });

  it('keeps the record under the key the sales data answers with', async () => {
    const { sut, salesDocuments, statuses } = makeSut();
    salesDocuments.resolvesAlias('ref-1 ', 'ref-1');

    await sut.execute(save(0, undefined, null, 'ref-1 '));

    expect(await statuses.find('ref-1 ')).toBeNull();
    expect(await statuses.find('ref-1')).not.toBeNull();
  });
});

async function approvedSut() {
  const made = makeSut();
  made.salesDocuments.answers(CONVERSION_PROFORMA);
  const record = approvedWithBrdTerms(NOW);
  await made.statuses.save(record);
  return { ...made, record };
}

function changeTerms(): SaveSettlementTermsCommand {
  return new SaveSettlementTermsCommand(
    'ref-1',
    3,
    'شرایط تغییر کرد',
    [prepayment(40), REST],
    FARHADI,
  );
}

describe('SaveSettlementTermsHandler with settled obligations (area 4)', () => {
  it('refuses a save while approved with a settled obligation, saving nothing', async () => {
    const { sut, statuses, accounts, record } = await approvedSut();
    accounts.holds(accountSettling(prepaymentOf(record), 1_000_000n, NOW));
    const saves = statuses.saves;

    const refusal = await sut
      .execute(changeTerms())
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ObligationSettled);
    expect((refusal as ObligationSettled).titles).toEqual(['پیش‌پرداخت']);
    expect(statuses.saves).toBe(saves);
  });

  it('takes the lock of the pro-forma’s customer', async () => {
    const { sut, unitOfWork } = await approvedSut();

    await sut.execute(changeTerms());

    expect(unitOfWork.lockKeysTaken()).toEqual([customerLockKey('02/1/002')]);
  });
});
