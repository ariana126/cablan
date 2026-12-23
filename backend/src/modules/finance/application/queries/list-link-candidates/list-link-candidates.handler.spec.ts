import { ProformaNotFound } from '@finance/application/exceptions';
import {
  accountSettling,
  bounced,
  cheque,
  deposit,
  prepaymentOf,
} from '@finance/application/support/account-fixtures';
import { ACCOUNT_NOW } from '@finance/application/support/account-write-sources';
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
  CONVERSION_PROFORMA,
  linkedInvoice,
} from '@finance/application/support/conversion-fixtures';
import { convertedProforma } from '@finance/application/support/return-fixtures';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { NOTHING_FREED } from '@finance/domain/value/proforma-ending';
import { SettledObligations } from '@finance/domain/value/settled-obligations';

import { ListLinkCandidatesHandler } from './list-link-candidates.handler';
import { ListLinkCandidatesQuery } from './list-link-candidates.query';

function makeSut() {
  const fakes = agreementChangeSources();
  const sut = new ListLinkCandidatesHandler(
    fakes.salesDocuments,
    fakes.startDates,
    fakes.statuses,
    fakes.statuses,
    fakes.statuses,
    fakes.accounts,
    fakes.unitOfWork,
  );
  const list = (reference = 'ref-2') =>
    sut.execute(new ListLinkCandidatesQuery(reference));
  return { ...fakes, fakes, list };
}

const NOTHING = { blockedBy: null, released: 0n, toCredit: 0n, rows: [] };

function voidedFirst(): ProformaStatus {
  const record = ProformaStatus.untouched('ref-1');
  record.voidProforma(
    'awaiting',
    'انصراف',
    {
      proforma: CONVERSION_PROFORMA,
      by: { userId: 'user-0', name: 'یاشار' },
      at: ACCOUNT_NOW,
      settled: SettledObligations.none(),
      invoicesWithDecidedReturns: null,
    },
    NOTHING_FREED,
  );
  return record;
}

describe('ListLinkCandidatesHandler', () => {
  it('lists the same customer’s others from the start date on, never itself, newest first', async () => {
    const { list, salesDocuments } = makeSut();
    salesDocuments.answers(
      CONVERSION_PROFORMA,
      NEXT_PROFORMA,
      THIRD_PROFORMA,
      { ...THIRD_PROFORMA, reference: 'ref-4', number: '1405100410' },
      { ...THIRD_PROFORMA, reference: 'ref-5', customer: null },
      {
        ...THIRD_PROFORMA,
        reference: 'ref-6',
        customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
      },
      {
        ...THIRD_PROFORMA,
        reference: 'ref-7',
        date: CalendarDate.fromString('2026-10-22'),
      },
    );

    const items = await list();

    expect(items.map((item) => item.reference)).toEqual([
      'ref-3',
      'ref-4',
      'ref-1',
    ]);
    expect(items[2]).toEqual({
      reference: 'ref-1',
      number: '1405090801',
      date: CONVERSION_PROFORMA.date,
      finalAmount: 100_000_000n,
      status: 'awaiting',
      replacement: { endsAs: 'void', ending: NOTHING, refusal: null },
      addOn: { refusal: null },
    });
  });

  it('lists none for a pro-forma with no customer, and refuses one not in the sales data', async () => {
    const { list, salesDocuments } = makeSut();
    salesDocuments.answers(
      { ...NEXT_PROFORMA, customer: null },
      { ...THIRD_PROFORMA, customer: null },
    );

    expect(await list()).toEqual([]);
    await expect(list('ref-none')).rejects.toBeInstanceOf(ProformaNotFound);
  });

  it('shows how a replacement ends each, and what that frees, reading each source once', async () => {
    const { list, salesDocuments, statuses, accounts } = makeSut();
    const old = convertedProforma(ACCOUNT_NOW);
    await statuses.save(old);
    accounts.holds(accountPaying(old, ACCOUNT_NOW));
    salesDocuments.links(linkedInvoice('10347', 20_000_000n));
    salesDocuments.receives(deposit('520', 20_000_000n));

    const items = await list();

    expect(items.at(-1)?.replacement).toEqual({
      endsAs: 'closed',
      ending: {
        blockedBy: null,
        released: 24_000_000n,
        toCredit: 14_000_000n,
        rows: [
          {
            obligationId: prepaymentOf(old).id.asString(),
            title: 'پیش‌پرداخت',
            released: 24_000_000n,
            toCredit: 14_000_000n,
          },
        ],
      },
      refusal: null,
    });
    expect([
      salesDocuments.proformaReads,
      salesDocuments.invoiceReads,
      salesDocuments.receiptReads,
    ]).toEqual([1, 1, 1]);
  });

  it('shows what blocks an ending, by that pro-forma’s own invoices and receipts', async () => {
    const { list, salesDocuments, statuses, accounts } = makeSut();
    const old = approvedWithBrdTerms(ACCOUNT_NOW);
    await statuses.save(old);
    const received = cheque('530', '594227', 13_000_000n);
    accounts.holds(
      accountSettling(
        prepaymentOf(old),
        13_000_000n,
        ACCOUNT_NOW,
        undefined,
        undefined,
        received,
      ),
    );
    salesDocuments.receives(bounced(received));
    salesDocuments.links(
      linkedInvoice('10399', 1_000_000n, '2026-12-28', 'ref-3'),
    );

    const items = await list();

    expect(items.at(-1)?.replacement).toMatchObject({
      endsAs: 'void',
      ending: { ...NOTHING, blockedBy: 'bounced-cheque' },
      refusal: null,
    });
  });

  it('gives no ending for a void one, and refuses an add-on to it', async () => {
    const { list, statuses } = makeSut();
    await statuses.save(voidedFirst());

    const items = await list();

    expect(items.at(-1)).toMatchObject({
      status: 'void',
      replacement: { endsAs: null, ending: null, refusal: null },
      addOn: { refusal: 'void' },
    });
  });

  it('refuses a second replacement, never an add-on for it', async () => {
    const { list, statuses } = makeSut();
    await statuses.save(
      linkedTo(
        ProformaStatus.untouched('ref-3'),
        'replacement',
        THIRD_PROFORMA,
        CONVERSION_PROFORMA,
        ACCOUNT_NOW,
      ),
    );

    const items = await list();

    expect(items.at(-1)).toMatchObject({
      replacement: { refusal: 'already-replaced' },
      addOn: { refusal: null },
    });
  });

  it('refuses both kinds for one whose links lead back to it, before anything else', async () => {
    const { list, statuses } = makeSut();
    const old = linkedTo(
      ProformaStatus.untouched('ref-1'),
      'add-on',
      CONVERSION_PROFORMA,
      NEXT_PROFORMA,
      ACCOUNT_NOW,
    );
    await statuses.save(old);
    await statuses.save(
      linkedTo(
        ProformaStatus.untouched('ref-3'),
        'replacement',
        THIRD_PROFORMA,
        CONVERSION_PROFORMA,
        ACCOUNT_NOW,
      ),
    );

    const items = await list();

    expect(
      items.map(({ reference, replacement, addOn }) => [
        reference,
        replacement.refusal,
        addOn.refusal,
      ]),
    ).toEqual([
      ['ref-3', 'circular', 'circular'],
      ['ref-1', 'circular', 'circular'],
    ]);
  });

  it('shows the state before a reopen that commits while the receipts are read', async () => {
    const { list, fakes, salesDocuments, statuses, accounts } = makeSut();
    const old = convertedProforma(ACCOUNT_NOW);
    await statuses.save(old);
    accounts.holds(accountPaying(old, ACCOUNT_NOW));
    salesDocuments.links(linkedInvoice('10347', 20_000_000n));
    salesDocuments.receives(deposit('520', 20_000_000n));
    await moveOld(fakes, 'close', {
      toCredit: 14_000_000n,
      released: 24_000_000n,
    });
    salesDocuments.commitsDuringRead('receipts', () =>
      moveOld(fakes, 'reopen'),
    );

    const items = await list();

    const reopened = await statuses.find('ref-1');
    expect(reopened?.status()).toBe('approved');
    expect(items.at(-1)).toMatchObject({
      reference: 'ref-1',
      status: 'closed',
      replacement: { endsAs: null, ending: null, refusal: null },
    });
  });

  it('reads the records, the settlements and the links on one snapshot', async () => {
    const { list, fakes, statuses, accounts, unitOfWork } = makeSut();
    const old = approvedWithBrdTerms(ACCOUNT_NOW);
    await statuses.save(old);
    accounts.holds(accountPaying(old, ACCOUNT_NOW));
    const outside = financeReadsOutsideSnapshot(fakes);

    await list();

    expect(outside).toEqual([]);
    expect(unitOfWork.snapshotsRead()).toBe(1);
  });
});
