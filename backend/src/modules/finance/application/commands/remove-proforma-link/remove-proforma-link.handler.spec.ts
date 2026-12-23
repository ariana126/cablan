import { customerLockKey } from '@finance/application/service/customer-lock';
import { CUSTOMER_CODE } from '@finance/application/support/account-fixtures';
import {
  ACCOUNT_NOW,
  KARIMI,
} from '@finance/application/support/account-write-sources';
import { NEXT_PROFORMA } from '@finance/application/support/agreement-change-fixtures';
import { agreementChangeSources } from '@finance/application/support/agreement-change-sources';
import { CONVERSION_PROFORMA } from '@finance/application/support/conversion-fixtures';
import { ProformaLinkRemoved } from '@finance/domain/events/proforma-link-removed.event';
import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { ProformaLinkNotFound } from '@finance/domain/exceptions/proforma-link-not-found.exception';
import { ReasonRequired } from '@finance/domain/exceptions/reason-required.exception';

import { LinkProformaCommand } from '../link-proforma/link-proforma.command';
import { LinkProformaHandler } from '../link-proforma/link-proforma.handler';
import { MoveProformaCommand } from '../move-proforma/move-proforma.command';
import { MoveProformaHandler } from '../move-proforma/move-proforma.handler';
import { RemoveProformaLinkCommand } from './remove-proforma-link.command';
import { RemoveProformaLinkHandler } from './remove-proforma-link.handler';

/** 1405100501 replaced 1405090801, void since. */
async function replacedSut() {
  const fakes = agreementChangeSources();
  const args = [
    fakes.salesDocuments,
    fakes.startDates,
    fakes.statuses,
    fakes.accounts,
    fakes.accounts,
    fakes.statuses,
    fakes.displayNames,
    fakes.clock,
    fakes.unitOfWork,
  ] as const;
  await new LinkProformaHandler(...args).execute(
    new LinkProformaCommand(
      'ref-2',
      'replacement',
      'ref-1',
      0,
      'awaiting',
      'تغییر سایز کابل',
      KARIMI,
    ),
  );
  const sut = new RemoveProformaLinkHandler(
    fakes.salesDocuments,
    fakes.startDates,
    fakes.statuses,
    fakes.displayNames,
    fakes.clock,
    fakes.unitOfWork,
  );
  return { ...fakes, sut, moves: new MoveProformaHandler(...args) };
}

const remove = (
  reference = 'ref-2',
  version = 1,
  reason: string | null = 'اشتباه در ثبت',
) => new RemoveProformaLinkCommand(reference, version, reason, KARIMI);

describe('RemoveProformaLinkHandler', () => {
  it('removes the link, changing neither one’s status, holding the customer’s lock', async () => {
    const { sut, statuses, unitOfWork } = await replacedSut();

    await sut.execute(remove());

    const holder = await statuses.find('ref-2');
    expect(holder?.link()).toBeNull();
    expect([holder?.status(), holder?.version()]).toEqual(['awaiting', 2]);
    expect(holder?.moves().at(-1)).toMatchObject({
      move: 'remove-link',
      by: { name: 'کریمی' },
      at: ACCOUNT_NOW,
      reason: 'اشتباه در ثبت',
      linkedReference: 'ref-1',
    });
    const old = await statuses.find('ref-1');
    expect(old?.status()).toBe('void');
    expect(statuses.dispatched.at(-1)).toBeInstanceOf(ProformaLinkRemoved);
    expect(statuses.dispatched.at(-1)).toMatchObject({
      number: '1405100501',
      customerName: 'الکتریک پارس',
      linkedProforma: { reference: 'ref-1', number: '1405090801' },
    });
    expect(unitOfWork.lockKeysTaken().at(-1)).toBe(
      customerLockKey(CUSTOMER_CODE),
    );
  });

  it('removes it once the new one is gone from the sales data, and the old one can be reopened', async () => {
    const { sut, moves, salesDocuments, statuses } = await replacedSut();
    salesDocuments.answers(CONVERSION_PROFORMA);

    await sut.execute(remove());
    await moves.execute(
      new MoveProformaCommand(
        'ref-1',
        'reopen',
        'void',
        'ادامه سفارش',
        null,
        KARIMI,
      ),
    );

    const old = await statuses.find('ref-1');
    expect(old?.status()).toBe('awaiting');
    expect(statuses.dispatched.at(-2)).toMatchObject({
      number: null,
      customerName: null,
      linkedProforma: { reference: 'ref-1', number: '1405090801' },
    });
  });

  it.each([
    ['the old one is', [NEXT_PROFORMA], '1405100501'],
    ['both are', [], null],
  ])('removes it once %s gone from the sales data', async (_, held, number) => {
    const { sut, salesDocuments, statuses } = await replacedSut();
    salesDocuments.answers(...held);

    await sut.execute(remove());

    expect(statuses.dispatched.at(-1)).toMatchObject({
      reference: 'ref-2',
      number,
      linkedProforma: { reference: 'ref-1', number: null },
    });
  });

  it('refuses in the contract’s order: no link, the version, the reason', async () => {
    const { sut, statuses } = await replacedSut();
    const saves = statuses.saves;

    // The old one holds no link: the page sends the holder's reference.
    for (const reference of ['ref-1', 'ref-3', 'ref-none']) {
      await expect(
        sut.execute(remove(reference, 9, null)),
      ).rejects.toBeInstanceOf(ProformaLinkNotFound);
    }
    await expect(sut.execute(remove('ref-2', 0, null))).rejects.toBeInstanceOf(
      ProformaChanged,
    );
    await expect(sut.execute(remove('ref-2', 1, ' '))).rejects.toBeInstanceOf(
      ReasonRequired,
    );
    expect(statuses.saves).toBe(saves);
  });

  it('lets the pair be linked again', async () => {
    const { sut, statuses } = await replacedSut();
    await sut.execute(remove());

    await expect(sut.execute(remove('ref-2', 2))).rejects.toBeInstanceOf(
      ProformaLinkNotFound,
    );
    const holder = await statuses.find('ref-2');
    expect(holder?.mayLink(NEXT_PROFORMA)).toBe(true);
  });
});
