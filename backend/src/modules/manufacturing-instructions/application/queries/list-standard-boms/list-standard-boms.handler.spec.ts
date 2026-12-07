import { ManufacturingInstructionsHarness } from '@manufacturing-instructions/application/support/manufacturing-instructions-harness';

import { ListStandardBomsHandler } from './list-standard-boms.handler';
import { ListStandardBomsQuery } from './list-standard-boms.query';

describe('ListStandardBomsHandler', () => {
  it('lists the standard BOMs of one MI, only the newest current', async () => {
    const harness = new ManufacturingInstructionsHarness();
    const mi = harness.mi('MI-100');
    const other = harness.mi('MI-200');
    const older = harness.standardBom(mi, '2026-11-01T08:00:00.000Z');
    const newer = harness.standardBom(mi, '2026-11-02T08:00:00.000Z');
    harness.standardBom(other, '2026-11-03T08:00:00.000Z');
    const sut = new ListStandardBomsHandler(harness.reads.standardBoms);

    const list = await sut.execute(new ListStandardBomsQuery(mi.id.asString()));

    expect(
      list.map(({ id, isCurrent, miCode }) => ({ id, isCurrent, miCode })),
    ).toEqual(
      expect.arrayContaining([
        { id: older.id.asString(), isCurrent: false, miCode: 'MI-100' },
        { id: newer.id.asString(), isCurrent: true, miCode: 'MI-100' },
      ]),
    );
    expect(list).toHaveLength(2);
  });
});
