import { EntityNotFound } from '@framework/domain';
import { Identity } from '@framework/domain';
import { GetManufacturingInstructionHandler } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction/get-manufacturing-instruction.handler';
import { GetManufacturingInstructionQuery } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction/get-manufacturing-instruction.query';
import { ListManufacturingInstructionsHandler } from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/list-manufacturing-instructions.handler';
import { ListManufacturingInstructionsQuery } from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/list-manufacturing-instructions.query';
import { ManufacturingInstructionsHarness } from '@manufacturing-instructions/application/support/manufacturing-instructions-harness';

import { GetManufacturingInstructionByMiCodeHandler } from './get-manufacturing-instruction-by-mi-code.handler';
import { GetManufacturingInstructionByMiCodeQuery } from './get-manufacturing-instruction-by-mi-code.query';

function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {},
    (error: unknown) => error,
  );
}

describe('reading MIs', () => {
  it('finds an MI by its code written in Persian digits, with its standard BOMs counted and the newest current', async () => {
    const harness = new ManufacturingInstructionsHarness();
    const mi = harness.mi('1001');
    harness.standardBom(mi, '2026-11-01T08:00:00.000Z');
    const newest = harness.standardBom(mi, '2026-11-02T08:00:00.000Z');
    const sut = new GetManufacturingInstructionByMiCodeHandler(
      harness.reads.manufacturingInstructions,
    );

    const found = await sut.execute(
      new GetManufacturingInstructionByMiCodeQuery('۱۰۰۱'),
    );

    expect(found).toMatchObject({
      id: mi.id.asString(),
      miCode: '1001',
      standardBomCount: 2,
      currentStandardBomId: newest.id.asString(),
    });
  });

  it('answers an unknown MI code as not found, naming the code', async () => {
    const sut = new GetManufacturingInstructionByMiCodeHandler(
      new ManufacturingInstructionsHarness().reads.manufacturingInstructions,
    );

    expect(
      await errorOf(
        sut.execute(new GetManufacturingInstructionByMiCodeQuery('MI-9')),
      ),
    ).toEqual(EntityNotFound.withId(Identity.fromString('MI-9')));
  });

  it('answers an unknown MI id as not found', async () => {
    const sut = new GetManufacturingInstructionHandler(
      new ManufacturingInstructionsHarness().reads.manufacturingInstructions,
    );

    expect(
      await errorOf(
        sut.execute(new GetManufacturingInstructionQuery(Identity.new())),
      ),
    ).toBeInstanceOf(EntityNotFound);
  });

  it('lists the MIs of one product by MI code', async () => {
    const harness = new ManufacturingInstructionsHarness();
    harness.mi('MI-300');
    harness.mi('MI-100');
    const sut = new ListManufacturingInstructionsHandler(
      harness.reads.manufacturingInstructions,
    );

    const list = await sut.execute(
      new ListManufacturingInstructionsQuery(harness.productId.asString()),
    );
    const none = await sut.execute(
      new ListManufacturingInstructionsQuery(harness.otherProductId.asString()),
    );

    expect(list.items.map((item) => item.miCode)).toEqual(['MI-100', 'MI-300']);
    expect(none.items).toEqual([]);
  });

  it('has no current standard BOM for an MI with none', async () => {
    const harness = new ManufacturingInstructionsHarness();
    harness.mi('1001');
    const sut = new GetManufacturingInstructionByMiCodeHandler(
      harness.reads.manufacturingInstructions,
    );

    const found = await sut.execute(
      new GetManufacturingInstructionByMiCodeQuery('1001'),
    );

    expect(found.currentStandardBomId).toBeNull();
  });

  // Review: what pins a daily BOM reads the MI's current standard BOM under
  // a share lock, so a standard BOM registered meanwhile either commits
  // first (and is read) or waits and late-pins it.
  it('reads the MI under a share lock when asked, inside the caller’s unit of work', async () => {
    const harness = new ManufacturingInstructionsHarness();
    harness.mi('1001');
    const sut = new GetManufacturingInstructionByMiCodeHandler(
      harness.reads.manufacturingInstructions,
    );

    await harness.unitOfWork.run(() =>
      sut.execute(new GetManufacturingInstructionByMiCodeQuery('1001', true)),
    );

    expect(harness.reads.lockedForShare).toEqual(['1001']);
  });

  it('refuses a share lock outside a unit of work, where it would hold nothing', async () => {
    const harness = new ManufacturingInstructionsHarness();
    harness.mi('1001');
    const sut = new GetManufacturingInstructionByMiCodeHandler(
      harness.reads.manufacturingInstructions,
    );

    await expect(
      sut.execute(new GetManufacturingInstructionByMiCodeQuery('1001', true)),
    ).rejects.toThrow('outside a unit of work');
  });
});
