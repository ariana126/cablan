import { ProformaAlreadyReplaced } from '@finance/domain/exceptions/proforma-already-replaced.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { LinkKind } from '@finance/domain/value/proforma-link';

import { CONVERSION_PROFORMA } from './conversion-fixtures';
import { InMemoryProformaStatusRepository } from './in-memory-proforma-status-repository';

// What the Prisma repository and reader do with links (area 7b), so a
// handler spec meets the same refusals.
const NOW = new Date('2026-12-31T06:30:00.000Z');
const BY = { userId: 'user-1', name: 'فرهادی' };

function linkedTo(
  target: string,
  reference: string,
  kind: LinkKind = 'replacement',
): ProformaStatus {
  const record = ProformaStatus.untouched(reference);
  record.linkTo(0, kind, target, '1405080101', 'دلیل', {
    proforma: { ...CONVERSION_PROFORMA, reference },
    by: BY,
    at: NOW,
  });
  return record;
}

function removeLinkOf(record: ProformaStatus): void {
  record.removeLink(
    record.version(),
    'دلیل',
    { by: BY, at: NOW },
    { number: null, customerName: null, targetNumber: null },
  );
}

describe('InMemoryProformaStatusRepository with links', () => {
  it('reads a link back, on its record and among those in force', async () => {
    const sut = new InMemoryProformaStatusRepository();
    const record = linkedTo('ref-old', 'ref-new');

    await sut.save(record);

    const found = await sut.find('ref-new');
    expect(found?.link()).toEqual(record.link());
    expect(await sut.inForce()).toEqual([
      { holder: 'ref-new', holderVersion: 1, link: record.link() },
    ]);
  });

  it('keeps a removed link, no longer in force', async () => {
    const sut = new InMemoryProformaStatusRepository();
    await sut.save(linkedTo('ref-old', 'ref-new'));
    const record = (await sut.find('ref-new'))!;
    removeLinkOf(record);

    await sut.save(record);

    expect(await sut.inForce()).toEqual([]);
    const found = await sut.find('ref-new');
    expect(found?.links()).toEqual(record.links());
    expect(found?.links()[0].removal?.version).toBe(2);
  });

  it('refuses a second replacement of one pro-forma, never a second add-on', async () => {
    const sut = new InMemoryProformaStatusRepository();
    await sut.save(linkedTo('ref-old', 'ref-2'));

    await expect(sut.save(linkedTo('ref-old', 'ref-3'))).rejects.toThrow(
      ProformaAlreadyReplaced,
    );
    await sut.save(linkedTo('ref-old', 'ref-4', 'add-on'));
    await sut.save(linkedTo('ref-old', 'ref-5', 'add-on'));

    expect(await sut.find('ref-3')).toBeNull();
    const inForce = await sut.inForce();
    expect(inForce.map(({ holder }) => holder)).toEqual([
      'ref-2',
      'ref-4',
      'ref-5',
    ]);
  });
});
