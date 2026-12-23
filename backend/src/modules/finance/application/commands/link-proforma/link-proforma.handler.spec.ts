import { ProformaNotFound } from '@finance/application/exceptions';
import { customerLockKey } from '@finance/application/service/customer-lock';
import {
  CUSTOMER_CODE,
  prepaymentOf,
} from '@finance/application/support/account-fixtures';
import {
  ACCOUNT_NOW,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import {
  accountPaying,
  linkedTo,
  NEXT_PROFORMA,
  THIRD_PROFORMA,
} from '@finance/application/support/agreement-change-fixtures';
import { agreementChangeSources } from '@finance/application/support/agreement-change-sources';
import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';
import { convertedProforma } from '@finance/application/support/return-fixtures';
import { ProformaClosed } from '@finance/domain/events/proforma-closed.event';
import { ProformaLinked } from '@finance/domain/events/proforma-linked.event';
import { ProformaVoided } from '@finance/domain/events/proforma-voided.event';
import { LinkedProformaNotFound } from '@finance/domain/exceptions/linked-proforma-not-found.exception';
import { LinkedProformaOfAnotherCustomer } from '@finance/domain/exceptions/linked-proforma-of-another-customer.exception';
import { ProformaAlreadyLinked } from '@finance/domain/exceptions/proforma-already-linked.exception';
import { ProformaAlreadyReplaced } from '@finance/domain/exceptions/proforma-already-replaced.exception';
import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { ProformaEndingChanged } from '@finance/domain/exceptions/proforma-ending-changed.exception';
import { ProformaHasUnconvertedInvoices } from '@finance/domain/exceptions/proforma-has-unconverted-invoices.exception';
import { ProformaLinkCircular } from '@finance/domain/exceptions/proforma-link-circular.exception';
import { ProformaNotLinkable } from '@finance/domain/exceptions/proforma-not-linkable.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import { ProformaVoid } from '@finance/domain/exceptions/proforma-void.exception';
import { ReasonRequired } from '@finance/domain/exceptions/reason-required.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { NOTHING_FREED } from '@finance/domain/value/proforma-ending';
import { LinkKind } from '@finance/domain/value/proforma-link';
import { ProformaStatusName } from '@finance/domain/value/proforma-status-name';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { SettledObligations } from '@finance/domain/value/settled-obligations';

import { LinkProformaCommand } from './link-proforma.command';
import { LinkProformaHandler } from './link-proforma.handler';

const REASON = 'تغییر سایز کابل';

interface Asked {
  readonly reference?: string;
  readonly kind?: LinkKind;
  readonly target?: string;
  readonly version?: number;
  readonly status?: ProformaStatusName;
  readonly reason?: string | null;
  readonly toCredit?: bigint;
  readonly released?: bigint;
}

function link(asked: Asked = {}): LinkProformaCommand {
  return new LinkProformaCommand(
    asked.reference ?? 'ref-2',
    asked.kind ?? 'replacement',
    asked.target ?? 'ref-1',
    asked.version ?? 0,
    asked.status ?? 'approved',
    asked.reason === undefined ? REASON : asked.reason,
    KARIMI,
    { toCredit: asked.toCredit ?? 0n, released: asked.released ?? 0n },
  );
}

function makeSut() {
  const fakes = agreementChangeSources();
  const sut = new LinkProformaHandler(
    fakes.salesDocuments,
    fakes.startDates,
    fakes.statuses,
    fakes.accounts,
    fakes.accounts,
    fakes.statuses,
    fakes.displayNames,
    fakes.clock,
    fakes.unitOfWork,
  );
  return { ...fakes, sut };
}

/** 1405090801 (`old`), 20,000,000 of its prepayment paid. */
async function paidSut(old = approvedWithBrdTerms(ACCOUNT_NOW)) {
  const made = makeSut();
  await made.statuses.save(old);
  made.accounts.holds(accountPaying(old, ACCOUNT_NOW));
  return { ...made, old };
}

function voided(reference: string, proforma: ProformaSummary) {
  const record = ProformaStatus.untouched(reference);
  record.voidProforma(
    'awaiting',
    'انصراف',
    {
      proforma,
      by: { userId: 'user-0', name: 'یاشار' },
      at: ACCOUNT_NOW,
      settled: SettledObligations.none(),
      invoicesWithDecidedReturns: null,
    },
    NOTHING_FREED,
  );
  record.releaseEvents();
  return record;
}

describe('LinkProformaHandler replacing', () => {
  it('voids the old one, frees its payments and records the link, on the three records', async () => {
    const { sut, statuses, accounts, unitOfWork } = await paidSut();

    await sut.execute(link({ toCredit: 20_000_000n }));

    const old = await statuses.find('ref-1');
    expect(old?.status()).toBe('void');
    expect(old?.moves().at(-1)).toMatchObject({
      move: 'void',
      reason: REASON,
      by: { name: 'کریمی' },
      linkedReference: 'ref-2',
    });
    const holder = await statuses.find('ref-2');
    expect([holder?.status(), holder?.version()]).toEqual(['awaiting', 1]);
    expect(holder?.link()).toMatchObject({
      kind: 'replacement',
      targetReference: 'ref-1',
      reason: REASON,
    });
    const account = await accounts.find(CUSTOMER_CODE);
    expect(account?.creditBalance()).toBe(20_000_000n);
    expect(statuses.dispatched.map((event) => event.constructor)).toEqual([
      ProformaVoided,
      ProformaLinked,
    ]);
    expect(statuses.dispatched).toMatchObject([
      { linkedProforma: { reference: 'ref-2', number: '1405100501' } },
      { linkedProforma: { reference: 'ref-1', number: '1405090801' } },
    ]);
    expect(unitOfWork.lockKeysTaken()).toEqual([
      customerLockKey(CUSTOMER_CODE),
    ]);
  });

  it('closes the old one once an invoice is converted on it', async () => {
    const record = convertedProforma(ACCOUNT_NOW);
    const { sut, statuses, accounts, salesDocuments } = await paidSut(record);
    salesDocuments.links(linkedInvoice('10347', 20_000_000n));

    await sut.execute(link({ toCredit: 14_000_000n, released: 24_000_000n }));

    const old = await statuses.find('ref-1');
    expect(old?.status()).toBe('closed');
    expect(statuses.dispatched[0]).toBeInstanceOf(ProformaClosed);
    const account = await accounts.find(CUSTOMER_CODE);
    expect(account?.creditBalance()).toBe(14_000_000n);
    expect(
      account
        ?.activeSettlements()
        .filter((each) => each.kind === 'release')
        .map(({ amount, obligation }) => [amount, obligation?.obligationId]),
    ).toEqual([[24_000_000n, prepaymentOf(old!).id.asString()]]);
  });

  it('voids an old one still awaiting, writing no account', async () => {
    const { sut, statuses, accounts } = makeSut();

    await sut.execute(link({ status: 'awaiting' }));

    const old = await statuses.find('ref-1');
    expect(old?.status()).toBe('void');
    expect(accounts.saves).toBe(0);
  });

  it('leaves one already void as it is', async () => {
    const { sut, statuses } = makeSut();
    await statuses.save(voided('ref-1', CONVERSION_PROFORMA));

    await sut.execute(link({ status: 'void' }));

    const old = await statuses.find('ref-1');
    expect(old?.version()).toBe(1);
    const holder = await statuses.find('ref-2');
    expect(holder?.link()?.targetReference).toBe('ref-1');
  });

  it('refuses one already void that is said to free something', async () => {
    const { sut, statuses } = makeSut();
    await statuses.save(voided('ref-1', CONVERSION_PROFORMA));

    await expect(
      sut.execute(link({ status: 'void', toCredit: 1n })),
    ).rejects.toBeInstanceOf(ProformaEndingChanged);
  });

  it('keeps the link under the keys the sales data answers with', async () => {
    const { sut, salesDocuments, statuses } = makeSut();
    salesDocuments.resolvesAlias('ref-1 ', 'ref-1');
    salesDocuments.resolvesAlias('ref-2 ', 'ref-2');

    await sut.execute(
      link({ reference: 'ref-2 ', target: 'ref-1 ', status: 'awaiting' }),
    );

    const holder = await statuses.find('ref-2');
    expect(holder?.link()?.targetReference).toBe('ref-1');
  });
});

describe('LinkProformaHandler adding', () => {
  it('writes the new one’s record alone, the reason optional', async () => {
    const { sut, statuses, accounts } = await paidSut();
    const saves = statuses.saves;

    await sut.execute(link({ kind: 'add-on', reason: null }));

    expect(statuses.saves).toBe(saves + 1);
    expect(accounts.saves).toBe(0);
    const old = await statuses.find('ref-1');
    expect([old?.status(), old?.version()]).toEqual(['approved', 3]);
    const holder = await statuses.find('ref-2');
    expect(holder?.link()).toMatchObject({ kind: 'add-on', reason: null });
  });

  it('takes any number on one original', async () => {
    const { sut, statuses } = await paidSut();

    await sut.execute(link({ kind: 'add-on' }));
    await sut.execute(link({ kind: 'add-on', reference: 'ref-3' }));

    const inForce = await statuses.inForce();
    expect(
      inForce.map(({ holder, link: { targetReference } }) => [
        holder,
        targetReference,
      ]),
    ).toEqual([
      ['ref-2', 'ref-1'],
      ['ref-3', 'ref-1'],
    ]);
  });

  it('takes none on a void one, whatever the reason or amounts', async () => {
    const { sut, statuses } = makeSut();
    await statuses.save(voided('ref-1', CONVERSION_PROFORMA));

    await expect(
      sut.execute(link({ kind: 'add-on', status: 'void', toCredit: 1n })),
    ).rejects.toBeInstanceOf(ProformaVoid);
    expect(await statuses.find('ref-2')).toBeNull();
  });
});

describe('LinkProformaHandler refusing, in the contract’s order', () => {
  // Each case breaks its own check and every later one it can.
  type Made = Awaited<ReturnType<typeof paidSut>>;
  const OTHER = { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' };
  const late: Asked = { reason: ' ', toCredit: 1n };
  const cases: readonly [
    string,
    (made: Made) => void | Promise<void>,
    Asked,
    new (...args: never[]) => Error,
  ][] = [
    [
      'the new one is not in the sales data',
      () => {},
      { reference: 'ref-none', target: 'ref-none', version: 9, ...late },
      ProformaNotFound,
    ],
    [
      'the new one moved since',
      ({ statuses }) => statuses.save(voided('ref-2', NEXT_PROFORMA)),
      { version: 0, target: 'ref-none', ...late },
      ProformaChanged,
    ],
    [
      'the new one is void',
      ({ statuses }) => statuses.save(voided('ref-2', NEXT_PROFORMA)),
      { version: 1, target: 'ref-none', ...late },
      ProformaNotLinkable,
    ],
    [
      'the new one has no customer',
      ({ salesDocuments }) =>
        salesDocuments.answers({ ...NEXT_PROFORMA, customer: null }),
      { target: 'ref-none', ...late },
      ProformaNotLinkable,
    ],
    [
      'the new one is linked already',
      ({ statuses }) =>
        statuses.save(
          linkedTo(
            ProformaStatus.untouched('ref-2'),
            'add-on',
            NEXT_PROFORMA,
            THIRD_PROFORMA,
            ACCOUNT_NOW,
          ),
        ),
      { version: 1, target: 'ref-none', ...late },
      ProformaAlreadyLinked,
    ],
    [
      'the old one is not in the sales data',
      () => {},
      { target: 'ref-none', status: 'closed', ...late },
      LinkedProformaNotFound,
    ],
    [
      'the old one is another customer’s',
      ({ salesDocuments }) =>
        salesDocuments.answers(NEXT_PROFORMA, {
          ...CONVERSION_PROFORMA,
          customer: OTHER,
        }),
      { status: 'closed', ...late },
      LinkedProformaOfAnotherCustomer,
    ],
    [
      'the old one has no customer',
      ({ salesDocuments }) =>
        salesDocuments.answers(NEXT_PROFORMA, {
          ...CONVERSION_PROFORMA,
          customer: null,
        }),
      { status: 'closed', ...late },
      LinkedProformaOfAnotherCustomer,
    ],
    [
      'the old one’s status moved since',
      () => {},
      { target: 'ref-2', status: 'closed', ...late },
      ProformaStatusChanged,
    ],
    [
      'it is linked to itself',
      () => {},
      { target: 'ref-2', status: 'awaiting', ...late },
      ProformaLinkCircular,
    ],
    [
      'it would close a circle of two',
      async ({ statuses, old }) => {
        await statuses.save(
          linkedTo(
            (await statuses.find('ref-1')) ?? old,
            'replacement',
            CONVERSION_PROFORMA,
            NEXT_PROFORMA,
            ACCOUNT_NOW,
          ),
        );
      },
      late,
      ProformaLinkCircular,
    ],
    [
      'it would close a circle of three',
      async ({ statuses, old }) => {
        await statuses.save(
          linkedTo(
            (await statuses.find('ref-1')) ?? old,
            'add-on',
            CONVERSION_PROFORMA,
            THIRD_PROFORMA,
            ACCOUNT_NOW,
          ),
        );
        await statuses.save(
          linkedTo(
            ProformaStatus.untouched('ref-3'),
            'add-on',
            THIRD_PROFORMA,
            NEXT_PROFORMA,
            ACCOUNT_NOW,
          ),
        );
      },
      late,
      ProformaLinkCircular,
    ],
    [
      'the old one is replaced already',
      ({ statuses }) =>
        statuses.save(
          linkedTo(
            ProformaStatus.untouched('ref-3'),
            'replacement',
            THIRD_PROFORMA,
            CONVERSION_PROFORMA,
            ACCOUNT_NOW,
          ),
        ),
      late,
      ProformaAlreadyReplaced,
    ],
    [
      'a replacement has no reason',
      ({ salesDocuments }) =>
        salesDocuments.links(linkedInvoice('10348', 5_000_000n)),
      late,
      ReasonRequired,
    ],
    [
      'ending the old one is blocked',
      ({ salesDocuments }) =>
        salesDocuments.links(linkedInvoice('10348', 5_000_000n)),
      { toCredit: 1n },
      ProformaHasUnconvertedInvoices,
    ],
    [
      'ending the old one no longer frees what was shown',
      () => {},
      { toCredit: 19_000_000n },
      ProformaEndingChanged,
    ],
  ];

  it.each(cases)('when %s', async (_, prepare, asked, Refusal) => {
    const made = await paidSut();
    await prepare(made);
    const before = [made.statuses.saves, made.accounts.saves];

    await expect(made.sut.execute(link(asked))).rejects.toBeInstanceOf(Refusal);
    expect([made.statuses.saves, made.accounts.saves]).toEqual(before);
  });
});
