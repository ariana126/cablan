import { EntityNotFound, Identity } from '@framework/domain';
import {
  catalogIds,
  ManufacturingInstructionsHarness,
} from '@manufacturing-instructions/application/support/manufacturing-instructions-harness';

import { GetStandardBomDetailHandler } from './get-standard-bom-detail.handler';
import { GetStandardBomDetailQuery } from './get-standard-bom-detail.query';

describe('GetStandardBomDetailHandler', () => {
  it('answers a standard BOM’s weighed composition and its total weight', async () => {
    const harness = new ManufacturingInstructionsHarness();
    const mi = harness.mi();
    const standardBom = harness.standardBom(mi, '2026-11-01T08:00:00.000Z', 12);
    const sut = new GetStandardBomDetailHandler(harness.reads.standardBoms);

    const detail = await sut.execute(
      new GetStandardBomDetailQuery(standardBom.id.asString()),
    );

    expect(detail).toMatchObject({
      standardBomId: standardBom.id.asString(),
      manufacturingInstructionId: mi.id.asString(),
      components: [
        {
          componentId: catalogIds.conductor,
          name: 'هادی',
          materials: [
            { materialId: catalogIds.copper, name: 'مسی', weight: 12 },
            { materialId: catalogIds.tin, name: 'قلع', weight: 12 },
          ],
        },
        { componentId: catalogIds.sheath },
      ],
      totalWeight: 36,
    });
  });

  it('answers a standard BOM that is gone as not found', async () => {
    const sut = new GetStandardBomDetailHandler(
      new ManufacturingInstructionsHarness().reads.standardBoms,
    );

    await expect(
      sut.execute(new GetStandardBomDetailQuery(Identity.new().asString())),
    ).rejects.toBeInstanceOf(EntityNotFound);
  });
});
