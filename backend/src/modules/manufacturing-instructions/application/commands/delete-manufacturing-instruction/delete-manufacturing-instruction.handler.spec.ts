import { RecordHasDependents } from '@framework/application';
import { EntityNotFound, Identity } from '@framework/domain';
import { ManufacturingInstructionsHarness } from '@manufacturing-instructions/application/support/manufacturing-instructions-harness';
import { ManufacturingInstructionDeleted } from '@manufacturing-instructions/domain/events/manufacturing-instruction-deleted.event';

import { DeleteManufacturingInstructionCommand } from './delete-manufacturing-instruction.command';
import { DeleteManufacturingInstructionHandler } from './delete-manufacturing-instruction.handler';

function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {},
    (error: unknown) => error,
  );
}

function setUp() {
  const harness = new ManufacturingInstructionsHarness();
  const sut = new DeleteManufacturingInstructionHandler(
    harness.mis,
    harness.recordDependencies,
    harness.unitOfWork,
  );
  return { harness, sut, mi: harness.mi() };
}

describe('DeleteManufacturingInstructionHandler', () => {
  it('deletes an MI nothing references, recording its deletion', async () => {
    const { harness, sut, mi } = setUp();

    await sut.execute(new DeleteManufacturingInstructionCommand(mi.id));

    expect(harness.mis.all()).toEqual([]);
    expect(harness.mis.dispatchedEvents()).toEqual([
      expect.any(ManufacturingInstructionDeleted),
    ]);
  });

  it.each(['standard-bom', 'order', 'daily-bom'] as const)(
    'refuses an MI referenced by a %s, deleting nothing',
    async (kind) => {
      const { harness, sut, mi } = setUp();
      harness.inUse({ type: 'ManufacturingInstruction', id: mi.id }, kind);

      expect(
        await errorOf(
          sut.execute(new DeleteManufacturingInstructionCommand(mi.id)),
        ),
      ).toBeInstanceOf(RecordHasDependents);
      expect(harness.mis.all()).toHaveLength(1);
    },
  );

  // Review: a standard BOM, order or daily BOM referencing the MI meanwhile
  // is either seen and refuses the delete, or waits for it.
  it('holds the MI locked while it checks and deletes', async () => {
    const { harness, sut, mi } = setUp();

    await sut.execute(new DeleteManufacturingInstructionCommand(mi.id));

    expect(harness.mis.locked).toEqual([mi.id.asString()]);
  });

  it('answers an unknown MI as not found', async () => {
    const { sut } = setUp();

    expect(
      await errorOf(
        sut.execute(new DeleteManufacturingInstructionCommand(Identity.new())),
      ),
    ).toBeInstanceOf(EntityNotFound);
  });
});
