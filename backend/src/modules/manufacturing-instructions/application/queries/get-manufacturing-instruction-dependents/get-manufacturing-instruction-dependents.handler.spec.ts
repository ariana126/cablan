import { EntityNotFound, Identity } from '@framework/domain';
import { ManufacturingInstructionsHarness } from '@manufacturing-instructions/application/support/manufacturing-instructions-harness';

import { GetManufacturingInstructionDependentsHandler } from './get-manufacturing-instruction-dependents.handler';
import { GetManufacturingInstructionDependentsQuery } from './get-manufacturing-instruction-dependents.query';

// Issue #147's impact preview: what the System Admin's correction of an MI
// would touch, told before he confirms it — the very dependents the 409
// `record-has-dependents` lists.

function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {},
    (error: unknown) => error,
  );
}

function setUp() {
  const harness = new ManufacturingInstructionsHarness();
  const sut = new GetManufacturingInstructionDependentsHandler(
    harness.reads.manufacturingInstructions,
    harness.recordDependencies,
  );
  return { harness, sut, mi: harness.mi() };
}

describe('GetManufacturingInstructionDependentsHandler', () => {
  it('lists the standard BOMs, orders and daily BOMs using the MI, per kind, each named and in order', async () => {
    const { harness, sut, mi } = setUp();
    harness.probe.given(
      { type: 'ManufacturingInstruction', id: mi.id.asString() },
      [
        { kind: 'daily-bom', name: 'ORD-5003' },
        { kind: 'order', name: 'ORD-5001' },
        { kind: 'standard-bom', name: 'MI-100' },
        { kind: 'daily-bom', name: 'ORD-5002' },
      ],
    );

    const result = await sut.execute(
      new GetManufacturingInstructionDependentsQuery(mi.id),
    );

    expect(result).toEqual({
      dependents: [
        { kind: 'standard-bom', count: 1, names: ['MI-100'] },
        { kind: 'order', count: 1, names: ['ORD-5001'] },
        { kind: 'daily-bom', count: 2, names: ['ORD-5002', 'ORD-5003'] },
      ],
    });
  });

  it('lists none for an MI nothing uses', async () => {
    const { sut, mi } = setUp();

    const result = await sut.execute(
      new GetManufacturingInstructionDependentsQuery(mi.id),
    );

    expect(result).toEqual({ dependents: [] });
  });

  it('refuses an unknown MI as not found', async () => {
    const { sut } = setUp();
    const unknown = Identity.new();

    expect(
      await errorOf(
        sut.execute(new GetManufacturingInstructionDependentsQuery(unknown)),
      ),
    ).toEqual(EntityNotFound.withId(unknown));
  });
});
