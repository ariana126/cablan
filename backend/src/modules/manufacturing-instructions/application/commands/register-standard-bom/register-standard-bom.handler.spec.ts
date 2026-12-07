import { EntityNotFound, Identity } from '@framework/domain';
import { StandardBomManufacturingInstructionNotFound } from '@manufacturing-instructions/application/exceptions';
import {
  catalogIds,
  ManufacturingInstructionsHarness,
} from '@manufacturing-instructions/application/support/manufacturing-instructions-harness';
import { StandardBomRegistered } from '@manufacturing-instructions/domain/events/standard-bom-registered.event';
import { StandardBomWeightMissing } from '@manufacturing-instructions/domain/exceptions/standard-bom-weight-missing.exception';

import {
  RegisterStandardBomCommand,
  StandardBomWeightInput,
} from './register-standard-bom.command';
import { RegisterStandardBomHandler } from './register-standard-bom.handler';

const { conductor, sheath, copper, tin, pvc } = catalogIds;

const everyWeight = (): StandardBomWeightInput[] => [
  { componentId: conductor, materialId: copper, weight: 100 },
  { componentId: conductor, materialId: tin, weight: 5 },
  { componentId: sheath, materialId: pvc, weight: 40 },
];

function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {},
    (error: unknown) => error,
  );
}

function setUp() {
  const harness = new ManufacturingInstructionsHarness();
  const mi = harness.mi();
  const sut = new RegisterStandardBomHandler(
    harness.mis,
    harness.standardBoms,
    harness.pins,
    harness.reads.standardBoms,
    harness.unitOfWork,
  );
  const command = (weights = everyWeight(), miId: Identity = mi.id) =>
    new RegisterStandardBomCommand(miId, false, 'اولیه', weights);
  return { harness, sut, mi, command };
}

describe('RegisterStandardBomHandler', () => {
  it('registers a standard BOM weighing the MI, read back through the MI as its current one', async () => {
    const { sut, mi, command } = setUp();

    const registered = await sut.execute(command());

    expect(registered).toMatchObject({
      manufacturingInstructionId: mi.id.asString(),
      miCode: 'MI-100',
      standardLength: 305,
      productName: 'کابل NYY',
      active: false,
      description: 'اولیه',
      registeredAt: '2026-12-01T08:00:00.000Z',
      isCurrent: true,
      components: [
        {
          id: conductor,
          name: 'هادی',
          materials: [
            { id: copper, name: 'مسی', weight: 100 },
            { id: tin, name: 'قلع', weight: 5 },
          ],
        },
        { id: sheath, materials: [{ id: pvc, weight: 40 }] },
      ],
    });
  });

  it('makes a newer standard BOM current, the older one no longer', async () => {
    const { harness, sut, mi, command } = setUp();
    const older = harness.standardBom(mi, '2026-11-01T08:00:00.000Z');

    const newer = await sut.execute(command());

    const miRead = await harness.reads.manufacturingInstructions.findById(
      mi.id.asString(),
    );
    expect(miRead?.currentStandardBomId).toBe(newer.id);
    const olderRead = await harness.reads.standardBoms.findById(
      older.id.asString(),
    );
    expect(olderRead?.isCurrent).toBe(false);
  });

  it('pins the daily BOMs waiting for a standard BOM of its MI to it — late pinning', async () => {
    const { harness, sut, mi, command } = setUp();

    const registered = await sut.execute(command());

    expect(harness.pins.pinned).toEqual([
      {
        manufacturingInstructionId: mi.id.asString(),
        standardBomId: registered.id,
      },
    ]);
  });

  // Review focus 1: two registrations for one MI follow one another, so
  // late pinning pins to the first one committed.
  it('holds its MI’s row before anything else, so registrations for one MI follow one another', async () => {
    const { harness, sut, mi, command } = setUp();

    await sut.execute(command());

    expect(harness.mis.locked).toEqual([mi.id.asString()]);
  });

  it('records its registration for the audit log', async () => {
    const { harness, sut, command } = setUp();

    await sut.execute(command());

    expect(harness.standardBoms.dispatchedEvents()).toEqual([
      expect.any(StandardBomRegistered),
    ]);
  });

  it('refuses weights missing a line of the MI, registering and pinning nothing', async () => {
    const { harness, sut, command } = setUp();

    expect(await errorOf(sut.execute(command(everyWeight().slice(1))))).toEqual(
      StandardBomWeightMissing.of([
        { componentName: 'هادی', materialName: 'مسی' },
      ]),
    );
    expect(harness.standardBoms.all()).toEqual([]);
    expect(harness.pins.pinned).toEqual([]);
  });

  it('refuses an MI that does not exist as the request’s own 400', async () => {
    const { sut, command } = setUp();
    const unknown = Identity.new();

    const refusal = await errorOf(sut.execute(command(everyWeight(), unknown)));

    expect(refusal).toEqual(
      StandardBomManufacturingInstructionNotFound.withId(unknown.asString()),
    );
    expect(refusal).not.toBeInstanceOf(EntityNotFound);
  });
});
