import {
  accountSettling,
  bounced,
  cheque,
  CUSTOMER_CODE,
  deposit,
  prepaymentOf,
} from '@finance/application/support/account-fixtures';
import {
  accountPaying,
  linkedTo,
  NEXT_PROFORMA,
  THIRD_PROFORMA,
} from '@finance/application/support/agreement-change-fixtures';
import {
  agreementChangeSources,
  financeReadsOutsideSnapshot,
  moveOld,
} from '@finance/application/support/agreement-change-sources';
import {
  approvedWithBrdTerms,
  BRD_TERMS,
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { FixedFinanceStartDates } from '@finance/application/support/fixed-finance-start-dates';
import { InMemoryCustomerAccountRepository } from '@finance/application/support/in-memory-customer-account-repository';
import { InMemoryProformaStatusRepository } from '@finance/application/support/in-memory-proforma-status-repository';
import { convertedProforma } from '@finance/application/support/return-fixtures';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';

import { GetProformaHandler } from './get-proforma.handler';
import { GetProformaQuery } from './get-proforma.query';

const NOW = new Date('2026-12-31T06:30:00.000Z');
const LINKED = {
  reason: 'تغییر سایز کابل',
  by: 'یاشار',
  at: NOW,
};

function makeSut() {
  const salesDocuments = new StubSalesDocuments();
  salesDocuments.answers(CONVERSION_PROFORMA, NEXT_PROFORMA, THIRD_PROFORMA);
  const statuses = new InMemoryProformaStatusRepository();
  const accounts = new InMemoryCustomerAccountRepository();
  const sut = new GetProformaHandler(
    salesDocuments,
    new FixedFinanceStartDates(FinanceStartDate.fromString('2026-10-23')),
    statuses,
    accounts,
    new FixedClock(NOW),
    accounts,
    statuses,
    statuses,
    new ImmediateUnitOfWork(),
  );
  const read = (reference = 'ref-1') =>
    sut.execute(new GetProformaQuery(reference));
  return { read, salesDocuments, statuses, accounts };
}

async function paid(record = approvedWithBrdTerms(NOW)) {
  const made = makeSut();
  made.salesDocuments.receives(deposit('520', 20_000_000n));
  await made.statuses.save(record);
  made.accounts.holds(accountPaying(record, NOW));
  return { ...made, prepayment: prepaymentOf(record).id.asString() };
}

const context = (proforma = NEXT_PROFORMA) => ({
  proforma,
  by: { userId: 'user-0', name: 'یاشار' },
  at: NOW,
  settled: SettledObligations.none(),
  invoicesWithDecidedReturns: null,
});

describe('GetProformaHandler showing what a void or a close would do (area 7b)', () => {
  it('shows a paid approved one what each frees and releases, and offers both', async () => {
    const { read, salesDocuments, prepayment } = await paid();

    const detail = await read();

    const row = { obligationId: prepayment, title: 'پیش‌پرداخت' };
    expect(detail.endings).toEqual({
      void: {
        blockedBy: null,
        released: 0n,
        toCredit: 20_000_000n,
        rows: [{ ...row, released: 0n, toCredit: 20_000_000n }],
      },
      close: {
        blockedBy: null,
        released: 30_000_000n,
        toCredit: 20_000_000n,
        rows: [{ ...row, released: 30_000_000n, toCredit: 20_000_000n }],
      },
    });
    expect(detail.allowedMoves).toEqual(['void', 'close']);
    expect(salesDocuments.receiptReads).toBe(1);
    expect(salesDocuments.invoiceReads).toBe(1);
  });

  it('shows an awaiting one the void alone, and a void one neither', async () => {
    const { read, statuses } = makeSut();
    const nothing = { blockedBy: null, released: 0n, toCredit: 0n, rows: [] };

    const awaiting = await read();
    const record = ProformaStatus.untouched('ref-1');
    record.voidProforma(
      'awaiting',
      'دلیل',
      context(CONVERSION_PROFORMA),
      record.endingBy('void', {
        linked: [],
        settled: SettledObligations.none(),
        detailCode: CUSTOMER_CODE,
        bouncedReceipts: new Set(),
      }),
    );
    await statuses.save(record);
    const voided = await read();

    expect(awaiting.endings).toEqual({ void: nothing, close: null });
    expect(voided.endings).toEqual({ void: null, close: null });
  });

  it('offers only the close once an invoice is converted', async () => {
    const { read, salesDocuments } = await paid(convertedProforma(NOW));
    salesDocuments.links(linkedInvoice('10347', 20_000_000n));

    const detail = await read();

    expect(detail.endings.void?.blockedBy).toBe('converted-invoices');
    expect(detail.endings.close).toMatchObject({
      blockedBy: null,
      released: 24_000_000n,
      toCredit: 14_000_000n,
    });
    expect(detail.allowedMoves).toEqual(['close']);
  });

  it('offers only the step back of an unpaid one with an unconverted invoice', async () => {
    const { read, salesDocuments, statuses } = makeSut();
    await statuses.save(approvedWithBrdTerms(NOW));
    salesDocuments.links(linkedInvoice('10348', 5_000_000n));

    const detail = await read();

    const blocked = {
      blockedBy: 'unconverted-invoice',
      released: 0n,
      toCredit: 0n,
      rows: [],
    };
    expect(detail.endings).toEqual({ void: blocked, close: blocked });
    expect(detail.allowedMoves).toEqual(['step-back']);
  });

  it('is blocked by a bounced cheque, another account’s payments, and no customer', async () => {
    const received = cheque('530', '594227', 13_000_000n);
    const record = approvedWithBrdTerms(NOW);
    const bouncedSut = await paid(record);
    bouncedSut.accounts.holds(
      accountSettling(
        prepaymentOf(record),
        13_000_000n,
        NOW,
        CUSTOMER_CODE,
        undefined,
        received,
      ),
    );
    bouncedSut.salesDocuments.receives(bounced(received));
    const elsewhere = await paid();
    elsewhere.salesDocuments.answers({
      ...CONVERSION_PROFORMA,
      customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
    });
    const nobody = makeSut();
    await nobody.statuses.save(approvedWithBrdTerms(NOW));
    nobody.salesDocuments.answers({ ...CONVERSION_PROFORMA, customer: null });

    const blockers = await Promise.all(
      [bouncedSut, elsewhere, nobody].map(async ({ read }) => {
        const { endings, allowedMoves } = await read();
        return [
          endings.void?.blockedBy,
          endings.close?.blockedBy,
          allowedMoves,
        ];
      }),
    );

    expect(blockers).toEqual([
      ['bounced-cheque', 'bounced-cheque', []],
      ['other-account', 'other-account', []],
      [null, 'no-detail-code', ['step-back', 'void']],
    ]);
  });

  it('shows what closing released apart from what was paid', async () => {
    const record = approvedWithBrdTerms(NOW);
    const { read, statuses, accounts, prepayment } = await paid(record);
    const account = await accounts.find(CUSTOMER_CODE);
    const settled = SettledObligations.underLock(
      await accounts.activeOn([{ document: 'proforma', reference: 'ref-1' }]),
    );
    const stored = await statuses.find('ref-1');
    const ending = stored!.endingBy('close', {
      linked: [],
      settled,
      detailCode: CUSTOMER_CODE,
      bouncedReceipts: new Set(),
    });
    stored!.close(
      'approved',
      'تحویل کامل',
      { ...context(CONVERSION_PROFORMA), settled },
      ending,
    );
    account!.freeProforma(
      'ref-1',
      ending,
      'تحویل کامل',
      { ...context(), customerName: null },
      '1405090801',
    );
    await accounts.save(account!);
    await statuses.save(stored!);

    const detail = await read();

    expect(detail.obligationSettlements.get(prepayment)).toEqual({
      settled: 0n,
      released: 30_000_000n,
      stillOwed: 0n,
      settlements: [],
    });
  });
});

describe('GetProformaHandler showing links (area 7b)', () => {
  it('reads the other pro-formas only when there is a link', async () => {
    const { read, salesDocuments, statuses } = makeSut();
    await statuses.save(approvedWithBrdTerms(NOW));
    // Someone else's.
    await statuses.save(
      linkedTo(
        ProformaStatus.untouched('ref-3'),
        'add-on',
        THIRD_PROFORMA,
        NEXT_PROFORMA,
        NOW,
      ),
    );

    const detail = await read();

    expect(detail).toMatchObject({
      link: null,
      linkedFrom: [],
      canLink: true,
      termsProposal: null,
    });
    expect(salesDocuments.proformaReads).toBe(0);
  });

  it('shows its own link with the other’s number and status, and takes no other', async () => {
    const { read, salesDocuments, statuses } = makeSut();
    await statuses.save(approvedWithBrdTerms(NOW));
    await statuses.save(
      linkedTo(
        ProformaStatus.untouched('ref-2'),
        'replacement',
        NEXT_PROFORMA,
        CONVERSION_PROFORMA,
        NOW,
      ),
    );

    const detail = await read('ref-2');

    expect(detail.link).toEqual({
      kind: 'replacement',
      reference: 'ref-1',
      number: '1405090801',
      status: 'approved',
      holder: 'ref-2',
      holderVersion: 1,
      ...LINKED,
    });
    expect(detail.linkedFrom).toEqual([]);
    expect(detail.canLink).toBe(false);
    expect(detail.proformaNumbers.get('ref-1')).toBe('1405090801');
    expect(salesDocuments.proformaReads).toBe(1);
  });

  it('shows the ones pointing at it, the replacement first, those not in the sales data by reference alone', async () => {
    const { read, salesDocuments, statuses } = makeSut();
    await statuses.save(approvedWithBrdTerms(NOW));
    const holders = [
      { ...THIRD_PROFORMA, reference: 'ref-9', number: '1405100509' },
      { ...THIRD_PROFORMA, reference: 'ref-4', number: '1405100504' },
    ];
    for (const holder of holders) {
      await statuses.save(
        linkedTo(
          ProformaStatus.untouched(holder.reference),
          'add-on',
          holder,
          CONVERSION_PROFORMA,
          NOW,
        ),
      );
    }
    await statuses.save(
      linkedTo(
        ProformaStatus.untouched('ref-gone'),
        'replacement',
        { ...NEXT_PROFORMA, reference: 'ref-gone' },
        CONVERSION_PROFORMA,
        NOW,
      ),
    );
    salesDocuments.answers(CONVERSION_PROFORMA, ...holders);

    const detail = await read();

    expect(
      detail.linkedFrom.map((each) => [
        each.kind,
        each.reference,
        each.number,
        each.status,
        each.holder,
      ]),
    ).toEqual([
      ['replacement', 'ref-gone', null, 'awaiting', 'ref-gone'],
      ['add-on', 'ref-4', '1405100504', 'awaiting', 'ref-4'],
      ['add-on', 'ref-9', '1405100509', 'awaiting', 'ref-9'],
    ]);
    expect(salesDocuments.proformaReads).toBe(1);
  });

  it('doesn’t offer the reopening of a replaced one', async () => {
    const { read, statuses } = makeSut();
    const record = ProformaStatus.untouched('ref-1');
    record.voidProforma('awaiting', 'دلیل', context(CONVERSION_PROFORMA), {
      blockedBy: null,
      rows: [],
      freed: [],
      released: 0n,
      toCredit: 0n,
    });
    await statuses.save(record);
    const before = await read();
    await statuses.save(
      linkedTo(
        ProformaStatus.untouched('ref-2'),
        'replacement',
        NEXT_PROFORMA,
        CONVERSION_PROFORMA,
        NOW,
      ),
    );

    const after = await read();

    expect([before.allowedMoves, after.allowedMoves]).toEqual([['reopen'], []]);
  });
});

async function addOn(kind: 'add-on' | 'replacement' = 'add-on') {
  const made = makeSut();
  await made.statuses.save(approvedWithBrdTerms(NOW));
  const record = linkedTo(
    ProformaStatus.untouched('ref-3'),
    kind,
    THIRD_PROFORMA,
    CONVERSION_PROFORMA,
    NOW,
  );
  await made.statuses.save(record);
  return made;
}

describe('GetProformaHandler proposing an add-on’s terms (area 7b)', () => {
  it('offers the original’s, scaled, while it has none', async () => {
    const { read } = await addOn();

    const detail = await read('ref-3');

    expect(detail.termsProposal?.fromNumber).toBe('1405090801');
    expect(
      detail.termsProposal?.terms.map(({ amount, due }) => [amount, due]),
    ).toEqual([
      [
        { kind: 'fixed', rials: 6_000_000n },
        { basis: 'after-approval', date: null, days: 3, deliveryNumber: null },
      ],
      [
        { kind: 'fixed', rials: 7_000_000n },
        { basis: 'after-invoice', date: null, days: 30, deliveryNumber: null },
      ],
      [
        { kind: 'remainder' },
        { basis: 'after-invoice', date: null, days: 60, deliveryNumber: null },
      ],
    ]);
  });

  it('offers none to a replacement', async () => {
    const { read } = await addOn('replacement');

    expect(await read('ref-3')).toMatchObject({ termsProposal: null });
  });

  it('offers none once the sales data no longer holds the original', async () => {
    const { read, salesDocuments } = await addOn();
    salesDocuments.answers(THIRD_PROFORMA);

    expect(await read('ref-3')).toMatchObject({
      link: { number: null },
      termsProposal: null,
    });
  });

  it('offers none once the original’s terms don’t fit its amount', async () => {
    const { read, salesDocuments } = await addOn();
    salesDocuments.answers(
      { ...CONVERSION_PROFORMA, finalAmount: 65_000_000n },
      THIRD_PROFORMA,
    );

    expect(await read('ref-3')).toMatchObject({ termsProposal: null });
  });

  it('offers none once it has terms, or is void', async () => {
    const withTerms = await addOn();
    const record = await withTerms.statuses.find('ref-3');
    record!.saveDeliveries(
      1,
      approvedWithBrdTerms(NOW).deliveries(),
      null,
      context(THIRD_PROFORMA),
    );
    record!.saveTerms(
      2,
      BRD_TERMS,
      null,
      context({ ...THIRD_PROFORMA, finalAmount: 100_000_000n }),
    );
    await withTerms.statuses.save(record!);
    const voided = await addOn();
    const other = await voided.statuses.find('ref-3');
    other!.voidProforma('awaiting', 'دلیل', context(THIRD_PROFORMA), {
      blockedBy: null,
      rows: [],
      freed: [],
      released: 0n,
      toCredit: 0n,
    });
    await voided.statuses.save(other!);

    expect(await withTerms.read('ref-3')).toMatchObject({
      termsProposal: null,
    });
    expect(await voided.read('ref-3')).toMatchObject({ termsProposal: null });
  });
});

/** `ref-1` approved and paid 20,000,000, over the fakes the commands write through. */
async function paidBesideCommands() {
  const fakes = agreementChangeSources();
  const { salesDocuments, startDates, statuses, accounts, clock, unitOfWork } =
    fakes;
  const old = approvedWithBrdTerms(NOW);
  await statuses.save(old);
  accounts.holds(accountPaying(old, NOW));
  salesDocuments.receives(deposit('520', 20_000_000n));
  const sut = new GetProformaHandler(
    salesDocuments,
    startDates,
    statuses,
    accounts,
    clock,
    accounts,
    statuses,
    statuses,
    unitOfWork,
  );
  return { fakes, read: () => sut.execute(new GetProformaQuery('ref-1')) };
}

describe('GetProformaHandler beside a concurrent write (area 7b)', () => {
  it.each([
    ['invoices', 'closed', null, 30_000_000n],
    ['receipts', 'approved', { toCredit: 20_000_000n }, 0n],
  ] as const)(
    'shows one state, whole, when a close commits while the %s are read',
    async (during, status, close, released) => {
      const { fakes, read } = await paidBesideCommands();
      fakes.salesDocuments.commitsDuringRead(during, () =>
        moveOld(fakes, 'close', {
          toCredit: 20_000_000n,
          released: 30_000_000n,
        }),
      );

      const detail = await read();

      expect(detail).toMatchObject({ status, endings: { close } });
      const [prepayment] = detail.obligationSettlements.values();
      expect(prepayment.released).toBe(released);
    },
  );

  it('reads the record, the settlements, the decisions and the links on one snapshot', async () => {
    const { fakes, read } = await paidBesideCommands();
    await fakes.statuses.save(
      linkedTo(
        ProformaStatus.untouched('ref-3'),
        'add-on',
        THIRD_PROFORMA,
        CONVERSION_PROFORMA,
        NOW,
      ),
    );
    const outside = financeReadsOutsideSnapshot(fakes);

    const detail = await read();

    expect(detail.linkedFrom).toHaveLength(1);
    expect(outside).toEqual([]);
    expect(fakes.unitOfWork.snapshotsRead()).toBe(1);
  });
});
