import { RecordHasDependents } from '@framework/application';
import { EntityNotFound, Identity } from '@framework/domain';
import { ManufacturingInstructionsHarness } from '@manufacturing-instructions/application/support/manufacturing-instructions-harness';

import { DeleteStandardBomCommand } from './delete-standard-bom.command';
import { DeleteStandardBomHandler } from './delete-standard-bom.handler';

function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {},
    (error: unknown) => error,
  );
}

async function currentOf(
  harness: ManufacturingInstructionsHarness,
  miId: string,
): Promise<string | null> {
  const read = await harness.reads.manufacturingInstructions.findById(miId);
  return read?.currentStandardBomId ?? null;
}

function setUp() {
  const harness = new ManufacturingInstructionsHarness();
  const mi = harness.mi();
  const older = harness.standardBom(mi, '2026-11-01T08:00:00.000Z');
  const current = harness.standardBom(mi, '2026-11-02T08:00:00.000Z');
  const sut = new DeleteStandardBomHandler(
    harness.mis,
    harness.standardBoms,
    harness.recordDependencies,
    harness.unitOfWork,
  );
  return { harness, sut, mi, older, current };
}

describe('DeleteStandardBomHandler', () => {
  // Review: a daily BOM pinned while the standard BOM is deleted either
  // refuses the delete or reads its MI's current standard BOM without it.
  it('holds its MI locked while it checks and deletes, as registering one does', async () => {
    const { harness, sut, mi, older } = setUp();

    await sut.execute(new DeleteStandardBomCommand(older.id));

    expect(harness.mis.locked).toEqual([mi.id.asString()]);
  });

  it('makes the next newest standard BOM current when the current one is deleted', async () => {
    const { harness, sut, mi, older, current } = setUp();

    await sut.execute(new DeleteStandardBomCommand(current.id));

    expect(await currentOf(harness, mi.id.asString())).toBe(
      older.id.asString(),
    );
  });

  it('leaves its MI with no current standard BOM once the last one is deleted', async () => {
    const { harness, sut, mi, older, current } = setUp();

    await sut.execute(new DeleteStandardBomCommand(current.id));
    await sut.execute(new DeleteStandardBomCommand(older.id));

    expect(await currentOf(harness, mi.id.asString())).toBeNull();
  });

  it('refuses a standard BOM a daily BOM is pinned to, keeping it', async () => {
    const { harness, sut, current } = setUp();
    harness.inUse({ type: 'StandardBom', id: current.id }, 'daily-bom');

    expect(
      await errorOf(sut.execute(new DeleteStandardBomCommand(current.id))),
    ).toBeInstanceOf(RecordHasDependents);
    expect(harness.standardBoms.all()).toHaveLength(2);
  });

  it('answers an unknown standard BOM as not found', async () => {
    const { sut } = setUp();

    expect(
      await errorOf(sut.execute(new DeleteStandardBomCommand(Identity.new()))),
    ).toBeInstanceOf(EntityNotFound);
  });
});
