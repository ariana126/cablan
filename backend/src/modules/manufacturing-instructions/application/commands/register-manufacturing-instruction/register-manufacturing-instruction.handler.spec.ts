import { Identity } from '@framework/domain';
import {
  ManufacturingInstructionComponentMustHaveAtLeastOneMaterial,
  ManufacturingInstructionComponentNotFound,
  ManufacturingInstructionMustHaveAtLeastOneComponent,
  ManufacturingInstructionProductNotFound,
  MiCodeAlreadyExists,
} from '@manufacturing-instructions/application/exceptions';
import {
  catalogIds,
  ManufacturingInstructionsHarness,
} from '@manufacturing-instructions/application/support/manufacturing-instructions-harness';
import { ManufacturingInstructionRegistered } from '@manufacturing-instructions/domain/events/manufacturing-instruction-registered.event';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { StandardLength } from '@manufacturing-instructions/domain/value/standard-length.vo';

import { RegisterManufacturingInstructionCommand } from './register-manufacturing-instruction.command';
import { RegisterManufacturingInstructionHandler } from './register-manufacturing-instruction.handler';

const { conductor, sheath, copper, tin, pvc } = catalogIds;

function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {},
    (error: unknown) => error,
  );
}

function setUp() {
  const harness = new ManufacturingInstructionsHarness();
  const sut = new RegisterManufacturingInstructionHandler(
    harness.mis,
    harness.compositionFactory,
    harness.reads.manufacturingInstructions,
    harness.unitOfWork,
  );
  const command = (
    overrides: Partial<{
      productId: Identity;
      miCode: string;
      components: { componentId: string; materialIds: string[] }[];
    }> = {},
  ) =>
    new RegisterManufacturingInstructionCommand(
      overrides.productId ?? harness.productId,
      MiCode.fromString(overrides.miCode ?? 'MI-100'),
      StandardLength.of(305),
      overrides.components ?? [
        { componentId: conductor, materialIds: [copper, tin] },
        { componentId: sheath, materialIds: [pvc] },
      ],
    );
  return { harness, sut, command };
}

describe('RegisterManufacturingInstructionHandler', () => {
  it('registers the MI of the product with its composition, read back with no standard BOM', async () => {
    const { sut, command } = setUp();

    const registered = await sut.execute(command());

    expect(registered).toMatchObject({
      miCode: 'MI-100',
      standardLength: 305,
      productName: 'کابل NYY',
      productCode: 'P-1',
      components: [
        {
          componentId: conductor,
          name: 'هادی',
          materials: [
            { materialId: copper, name: 'مسی' },
            { materialId: tin, name: 'قلع' },
          ],
        },
        { componentId: sheath, name: 'روکش', materials: [{ materialId: pvc }] },
      ],
      standardBomCount: 0,
      currentStandardBomId: null,
      createdAt: '2026-12-01T08:00:00.000Z',
    });
  });

  it('records its registration for the audit log', async () => {
    const { harness, sut, command } = setUp();

    await sut.execute(command());

    expect(harness.mis.dispatchedEvents()).toEqual([
      expect.any(ManufacturingInstructionRegistered),
    ]);
  });

  it('refuses an MI code another MI has, written in Persian digits, as mi-code-already-exists', async () => {
    const { harness, sut, command } = setUp();
    harness.mi('1001');

    expect(await errorOf(sut.execute(command({ miCode: '۱۰۰۱' })))).toEqual(
      MiCodeAlreadyExists.withMiCode(MiCode.fromString('1001')),
    );
  });

  it('refuses a product that does not exist', async () => {
    const { sut, command } = setUp();
    const unknown = Identity.new();

    expect(await errorOf(sut.execute(command({ productId: unknown })))).toEqual(
      ManufacturingInstructionProductNotFound.withId(unknown.asString()),
    );
  });

  it('refuses an MI with no component', async () => {
    const { sut, command } = setUp();

    expect(
      await errorOf(sut.execute(command({ components: [] }))),
    ).toBeInstanceOf(ManufacturingInstructionMustHaveAtLeastOneComponent);
  });

  it('refuses a component with no material', async () => {
    const { sut, command } = setUp();

    expect(
      await errorOf(
        sut.execute(
          command({ components: [{ componentId: sheath, materialIds: [] }] }),
        ),
      ),
    ).toEqual(
      ManufacturingInstructionComponentMustHaveAtLeastOneMaterial.forComponent(
        sheath,
      ),
    );
  });

  it('refuses an unregistered component, registering nothing', async () => {
    const { harness, sut, command } = setUp();
    const unknown = Identity.new().asString();

    expect(
      await errorOf(
        sut.execute(
          command({
            components: [{ componentId: unknown, materialIds: [pvc] }],
          }),
        ),
      ),
    ).toEqual(ManufacturingInstructionComponentNotFound.withId(unknown));
    expect(harness.mis.all()).toEqual([]);
  });
});
