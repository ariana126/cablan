import {
  approvedWithBrdTerms,
  CONVERSION_PROFORMA,
} from '@finance/application/support/conversion-fixtures';

import { ProformaLinkRemoved } from './events/proforma-link-removed.event';
import { ProformaLinked } from './events/proforma-linked.event';
import { ProformaAlreadyLinked } from './exceptions/proforma-already-linked.exception';
import { ProformaChanged } from './exceptions/proforma-changed.exception';
import { ProformaLinkNotFound } from './exceptions/proforma-link-not-found.exception';
import { ProformaNotLinkable } from './exceptions/proforma-not-linkable.exception';
import { ReasonRequired } from './exceptions/reason-required.exception';
import {
  ProformaStatus,
  ProformaWriteContext,
} from './proforma-status.aggregate';
import { NOTHING_FREED } from './value/proforma-ending';
import { LinkKind } from './value/proforma-link';
import { SettledObligations } from './value/settled-obligations';

// Area 7b (design §5.4): a link recorded on the new pro-forma, pointing at
// the old one.
const NOW = new Date('2026-12-31T06:30:00.000Z');
const BY = { userId: 'user-1', name: 'فرهادی' };
const OLD = { reference: 'ref-old', number: '1405080101' };
const SUBJECT = {
  number: '1405090801',
  customerName: 'الکتریک پارس',
  targetNumber: OLD.number,
};

function context(
  customer = CONVERSION_PROFORMA.customer,
): ProformaWriteContext {
  return {
    proforma: { ...CONVERSION_PROFORMA, customer },
    by: BY,
    at: NOW,
    settled: SettledObligations.none(),
    invoicesWithDecidedReturns: null,
  };
}

function link(
  record: ProformaStatus,
  {
    kind = 'replacement',
    reason = 'تغییر سایز کابل',
    version = record.version(),
    target = OLD,
  }: {
    kind?: LinkKind;
    reason?: string | null;
    version?: number;
    target?: typeof OLD;
  } = {},
): void {
  record.linkTo(
    version,
    kind,
    target.reference,
    target.number,
    reason,
    context(),
  );
}

function linked(kind: LinkKind = 'replacement'): ProformaStatus {
  const record = ProformaStatus.untouched('ref-1');
  link(record, { kind });
  record.releaseEvents();
  return record;
}

function ended(move: 'voidProforma' | 'close'): ProformaStatus {
  const record = approvedWithBrdTerms(NOW);
  record[move]('approved', 'دلیل', context(), NOTHING_FREED);
  return record;
}

describe('ProformaStatus.linkTo', () => {
  it.each([
    ['awaiting', ProformaStatus.untouched('ref-1')],
    ['approved', approvedWithBrdTerms(NOW)],
  ])('links one %s, its status kept', (status, sut) => {
    const version = sut.version();

    link(sut);

    expect(sut.link()).toEqual({
      id: expect.any(String) as string,
      kind: 'replacement',
      targetReference: 'ref-old',
      reason: 'تغییر سایز کابل',
      by: BY,
      at: NOW,
      removal: null,
    });
    expect(sut.status()).toBe(status);
    expect(sut.version()).toBe(version + 1);
  });

  it.each([
    ['replacement', 'link-replacement'],
    ['add-on', 'link-add-on'],
  ] as const)('records a %s in the history and as one event', (kind, move) => {
    const sut = ProformaStatus.untouched('ref-1');

    link(sut, { kind });

    expect(sut.moves()).toEqual([
      expect.objectContaining({
        move,
        linkedReference: 'ref-old',
        reason: 'تغییر سایز کابل',
        fromStatus: 'awaiting',
        toStatus: 'awaiting',
      }),
    ]);
    expect(sut.releaseEvents()).toEqual([
      new ProformaLinked(
        'ref-1',
        '1405090801',
        'الکتریک پارس',
        kind,
        OLD,
        'تغییر سایز کابل',
      ),
    ]);
  });

  it('needs a reason for a replacement, none for an add-on', () => {
    const sut = ProformaStatus.untouched('ref-1');

    expect(() => link(sut, { reason: ' ' })).toThrow(ReasonRequired);
    expect(sut.version()).toBe(0);

    link(sut, { kind: 'add-on', reason: ' ' });
    expect(sut.link()?.reason).toBeNull();
  });

  it.each([
    ['void', ended('voidProforma')],
    ['closed', ended('close')],
  ])('refuses one %s', (_, sut) => {
    expect(() => link(sut)).toThrow(ProformaNotLinkable);
    expect(sut.mayLink(CONVERSION_PROFORMA)).toBe(false);
  });

  it('refuses one with no detail code', () => {
    const sut = ProformaStatus.untouched('ref-1');

    expect(() =>
      sut.linkTo(0, 'add-on', 'ref-old', '1', null, context(null)),
    ).toThrow(ProformaNotLinkable);
    expect(sut.mayLink({ ...CONVERSION_PROFORMA, customer: null })).toBe(false);
    expect(sut.mayLink(CONVERSION_PROFORMA)).toBe(true);
  });

  it('refuses a second link while one is in force', () => {
    const sut = linked('add-on');

    expect(() => link(sut)).toThrow(ProformaAlreadyLinked);
    expect(sut.mayLink(CONVERSION_PROFORMA)).toBe(false);
  });

  it('checks the version, then linkable, then already linked, then the reason', () => {
    const closed = linked();
    closed.voidProforma('awaiting', 'دلیل', context(), NOTHING_FREED);

    expect(() => link(closed, { version: 0, reason: null })).toThrow(
      ProformaChanged,
    );
    expect(() => link(closed, { reason: null })).toThrow(ProformaNotLinkable);
    expect(() => link(linked(), { reason: null })).toThrow(
      ProformaAlreadyLinked,
    );
  });

  it('answers the checks before the old pro-forma’s own on their own', () => {
    const sut = linked();

    expect(() => sut.assertMayLink(1, CONVERSION_PROFORMA)).toThrow(
      ProformaAlreadyLinked,
    );
    expect(() =>
      ProformaStatus.untouched('ref-1').assertMayLink(0, CONVERSION_PROFORMA),
    ).not.toThrow();
  });
});

function remove(
  record: ProformaStatus,
  reason: string | null = 'توافق لغو شد',
  version = record.version(),
  subject: Parameters<ProformaStatus['removeLink']>[3] = SUBJECT,
): void {
  record.removeLink(version, reason, { by: BY, at: NOW }, subject);
}

describe('ProformaStatus.removeLink', () => {
  it('removes the link in force, keeping it, whatever the status since', () => {
    const sut = linked();
    sut.voidProforma('awaiting', 'دلیل', context(), NOTHING_FREED);

    remove(sut);

    expect(sut.link()).toBeNull();
    expect(sut.links()).toEqual([
      expect.objectContaining({
        targetReference: 'ref-old',
        removal: { by: BY, at: NOW, reason: 'توافق لغو شد', version: 3 },
      }),
    ]);
    expect(sut.status()).toBe('void');
  });

  it('records it in the history and as one event, the new one gone from the sales data or not', () => {
    const sut = linked('add-on');

    remove(sut, 'توافق لغو شد', 1, {
      number: null,
      customerName: null,
      targetNumber: null,
    });

    expect(sut.moves().at(-1)).toMatchObject({
      move: 'remove-link',
      linkedReference: 'ref-old',
      reason: 'توافق لغو شد',
    });
    expect(sut.releaseEvents()).toEqual([
      new ProformaLinkRemoved(
        'ref-1',
        null,
        null,
        'add-on',
        { reference: 'ref-old', number: null },
        'توافق لغو شد',
      ),
    ]);
  });

  it('lets another link be made afterwards', () => {
    const sut = linked();
    remove(sut);

    link(sut, { target: { reference: 'ref-3', number: '3' } });

    expect(sut.link()?.targetReference).toBe('ref-3');
    expect(sut.links()).toHaveLength(2);
  });

  it('checks that there is one, then the version, then the reason', () => {
    const none = ProformaStatus.untouched('ref-1');
    const sut = linked();

    expect(() => remove(none, null, 7)).toThrow(ProformaLinkNotFound);
    expect(() => remove(sut, null, 0)).toThrow(ProformaChanged);
    expect(() => remove(sut, ' ')).toThrow(ReasonRequired);
    expect(sut.link()).not.toBeNull();
    expect(sut.version()).toBe(1);
  });
});
