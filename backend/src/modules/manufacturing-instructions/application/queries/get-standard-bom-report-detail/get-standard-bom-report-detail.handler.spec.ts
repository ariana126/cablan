import { ManufacturingInstructionsHarness } from '@manufacturing-instructions/application/support/manufacturing-instructions-harness';

import { GetStandardBomReportDetailHandler } from './get-standard-bom-report-detail.handler';
import { GetStandardBomReportDetailQuery } from './get-standard-bom-report-detail.query';

describe('GetStandardBomReportDetailHandler', () => {
  it('answers one standard BOM of an MI by its id, telling whether it is current', async () => {
    const harness = new ManufacturingInstructionsHarness();
    const mi = harness.mi('1001');
    const older = harness.standardBom(mi, '2026-11-01T08:00:00.000Z', 5);
    harness.standardBom(mi, '2026-11-02T08:00:00.000Z');
    const sut = new GetStandardBomReportDetailHandler(
      harness.reads.standardBoms,
    );

    const detail = await sut.execute(
      new GetStandardBomReportDetailQuery(older.id),
    );

    expect(detail).toMatchObject({
      id: older.id.asString(),
      miCode: '1001',
      productName: 'کابل NYY',
      standardLength: 305,
      description: null,
      registeredAt: '2026-11-01T08:00:00.000Z',
      isCurrent: false,
      totalWeight: 15,
    });
  });
});
