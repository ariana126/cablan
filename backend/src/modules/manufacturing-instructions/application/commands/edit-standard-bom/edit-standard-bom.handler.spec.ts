import { RecordHasDependents } from '@framework/application';
import { Identity, Role } from '@framework/domain';
import {
  catalogIds,
  ManufacturingInstructionsHarness,
} from '@manufacturing-instructions/application/support/manufacturing-instructions-harness';
import { StandardBomEdited } from '@manufacturing-instructions/domain/events/standard-bom-edited.event';
import { StandardBomLineNotInMi } from '@manufacturing-instructions/domain/exceptions/standard-bom-line-not-in-mi.exception';
import { StandardBomManufacturingInstructionImmutable } from '@manufacturing-instructions/domain/exceptions/standard-bom-manufacturing-instruction-immutable.exception';
import { StandardBomWeightMissing } from '@manufacturing-instructions/domain/exceptions/standard-bom-weight-missing.exception';

import { EditStandardBomCommand } from './edit-standard-bom.command';
import { EditStandardBomHandler } from './edit-standard-bom.handler';

const { conductor, sheath, copper, tin, pvc, steel } = catalogIds;

const weights = (copperGrams: number) => [
  { componentId: conductor, materialId: copper, weight: copperGrams },
  { componentId: conductor, materialId: tin, weight: 10 },
  { componentId: sheath, materialId: pvc, weight: 10 },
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
  const standardBom = harness.standardBom(mi, '2026-11-01T08:00:00.000Z');
  const sut = new EditStandardBomHandler(
    harness.mis,
    harness.standardBoms,
    harness.recordDependencies,
    harness.unitOfWork,
  );
  return { harness, sut, standardBom };
}

function pinned() {
  const context = setUp();
  context.harness.inUse(
    { type: 'StandardBom', id: context.standardBom.id },
    'daily-bom',
  );
  return context;
}

describe('EditStandardBomHandler', () => {
  it('takes a new description, active flag and weights', async () => {
    const { harness, sut, standardBom } = setUp();

    await sut.execute(
      new EditStandardBomCommand(
        standardBom.id,
        Role.Management,
        'اصلاح شده',
        false,
        weights(12),
      ),
    );

    const edited = await harness.reads.standardBoms.findById(
      standardBom.id.asString(),
    );
    expect(edited).toMatchObject({
      description: 'اصلاح شده',
      active: false,
      components: [{ materials: [{ id: copper, weight: 12 }, {}] }, {}],
    });
    expect(harness.standardBoms.dispatchedEvents()).toEqual([
      expect.any(StandardBomEdited),
    ]);
  });

  it('refuses a weight for a line its MI does not hold', async () => {
    const { sut, standardBom } = setUp();

    expect(
      await errorOf(
        sut.execute(
          new EditStandardBomCommand(
            standardBom.id,
            Role.Management,
            undefined,
            undefined,
            [
              ...weights(10),
              { componentId: sheath, materialId: steel, weight: 3 },
            ],
          ),
        ),
      ),
    ).toEqual(StandardBomLineNotInMi.of(sheath, steel));
  });

  it('refuses weighing no line at all, naming every line it lacks', async () => {
    const { sut, standardBom } = setUp();

    expect(
      await errorOf(
        sut.execute(
          new EditStandardBomCommand(
            standardBom.id,
            Role.SystemAdmin,
            undefined,
            undefined,
            [],
          ),
        ),
      ),
    ).toBeInstanceOf(StandardBomWeightMissing);
  });

  // Review: a daily BOM pinned while the standard BOM is edited either
  // refuses the edit or is pinned to the weights the edit leaves (#94).
  it('holds its MI locked while it checks and saves, as deleting one does', async () => {
    const { harness, sut, standardBom } = setUp();

    await sut.execute(
      new EditStandardBomCommand(
        standardBom.id,
        Role.Management,
        undefined,
        undefined,
        weights(12),
      ),
    );

    expect(harness.mis.locked).toEqual([
      standardBom.manufacturingInstructionId().asString(),
    ]);
  });

  it('holds its MI locked before it finds the standard BOM in use', async () => {
    const { harness, sut, standardBom } = pinned();

    const error = await errorOf(
      sut.execute(
        new EditStandardBomCommand(
          standardBom.id,
          Role.Management,
          undefined,
          undefined,
          weights(12).slice(1),
        ),
      ),
    );

    expect(error).toBeInstanceOf(RecordHasDependents);
    expect(harness.mis.locked).toEqual([
      standardBom.manufacturingInstructionId().asString(),
    ]);
  });

  it('refuses to move to another MI', async () => {
    const { sut, standardBom } = setUp();
    const otherMi = Identity.new();

    expect(
      await errorOf(
        sut.execute(
          new EditStandardBomCommand(
            standardBom.id,
            Role.SystemAdmin,
            undefined,
            undefined,
            undefined,
            otherMi,
          ),
        ),
      ),
    ).toEqual(
      StandardBomManufacturingInstructionImmutable.of(
        standardBom.id.asString(),
        otherMi.asString(),
      ),
    );
  });

  it('takes its own MI, sent again, with the rest of the edit', async () => {
    const { harness, sut, standardBom } = setUp();

    await sut.execute(
      new EditStandardBomCommand(
        standardBom.id,
        Role.Management,
        undefined,
        false,
        undefined,
        standardBom.manufacturingInstructionId(),
      ),
    );

    const read = await harness.reads.standardBoms.findById(
      standardBom.id.asString(),
    );
    expect(read?.active).toBe(false);
  });

  describe('a standard BOM a daily BOM is pinned to', () => {
    it('refuses to move to another MI as an edit of a record in use — the System Admin included', async () => {
      const { sut, standardBom } = pinned();

      expect(
        await errorOf(
          sut.execute(
            new EditStandardBomCommand(
              standardBom.id,
              Role.SystemAdmin,
              undefined,
              undefined,
              undefined,
              Identity.new(),
            ),
          ),
        ),
      ).toBeInstanceOf(RecordHasDependents);
    });

    // Its lines are its MI's composition as it was measured: weights for
    // another set of lines are a change of composition, never a correction.
    it.each([
      [
        'one line too many',
        [...weights(10), { componentId: sheath, materialId: steel, weight: 3 }],
      ],
      ['one line too few', weights(10).slice(0, 2)],
      ['no line at all', []],
      [
        'a material registered but in no line of its MI, under its first component',
        [
          ...weights(10),
          {
            componentId: conductor,
            materialId: Identity.new().asString(),
            weight: 1,
          },
        ],
      ],
    ])(
      'refuses weights for %s as an edit of a record in use — the System Admin included, before checking the lines',
      async (_label, given) => {
        const { harness, sut, standardBom } = pinned();

        const refusal = await errorOf(
          sut.execute(
            new EditStandardBomCommand(
              standardBom.id,
              Role.SystemAdmin,
              undefined,
              undefined,
              given,
            ),
          ),
        );

        expect(refusal).toBeInstanceOf(RecordHasDependents);
        expect((refusal as RecordHasDependents).dependents).toEqual([
          expect.objectContaining({ kind: 'daily-bom' }),
        ]);
        expect(harness.standardBoms.dispatchedEvents()).toEqual([]);
      },
    );

    it('is locked for Management', async () => {
      const { sut, standardBom } = pinned();

      expect(
        await errorOf(
          sut.execute(
            new EditStandardBomCommand(standardBom.id, Role.Management, 'x'),
          ),
        ),
      ).toBeInstanceOf(RecordHasDependents);
    });

    it('is corrected by the System Admin without confirmation — weights, description and active flag', async () => {
      const { harness, sut, standardBom } = pinned();

      await sut.execute(
        new EditStandardBomCommand(
          standardBom.id,
          Role.SystemAdmin,
          'x',
          false,
          weights(11),
        ),
      );

      const read = await harness.reads.standardBoms.findById(
        standardBom.id.asString(),
      );
      expect(read?.active).toBe(false);
    });
  });

  it('is not locked by the orders or daily BOMs of its MI alone', async () => {
    const { harness, sut, standardBom } = setUp();
    harness.inUse(
      {
        type: 'ManufacturingInstruction',
        id: standardBom.manufacturingInstructionId(),
      },
      'daily-bom',
    );

    await expect(
      sut.execute(
        new EditStandardBomCommand(standardBom.id, Role.Management, 'x'),
      ),
    ).resolves.toBeUndefined();
  });
});
