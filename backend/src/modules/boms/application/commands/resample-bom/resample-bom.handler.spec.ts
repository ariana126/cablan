import { SampledComponentInput } from '@boms/application/commands/bom-component.input';
import { BomMustHaveAtLeastOneComponent } from '@boms/application/exceptions';
import { BomCompositionFactory } from '@boms/application/service/bom-composition.factory';
import { InMemoryBomRepository } from '@boms/application/support/in-memory-bom-repository';
import { stubManufacturingInstructions } from '@boms/application/support/stub-manufacturing-instructions';
import { StubQueryBus } from '@boms/application/support/stub-query-bus';
import { Bom } from '@boms/domain/bom.aggregate';
import { BomNotResamplable } from '@boms/domain/exceptions/bom-not-resamplable.exception';
import { MaterialWeightTooSmall } from '@boms/domain/exceptions/material-weight-too-small.exception';
import { ApprovalStatus } from '@boms/domain/value/approval-status';
import { BomComponentLine } from '@boms/domain/value/bom-component-line.vo';
import { BomMaterialLine } from '@boms/domain/value/bom-material-line.vo';
import { MiClone } from '@boms/domain/value/mi-clone';
import { OrderNumber } from '@boms/domain/value/order-number.vo';
import { SampleLength } from '@boms/domain/value/sample-length.vo';
import { TrackingNumber } from '@boms/domain/value/tracking-number.vo';
import { Weight } from '@boms/domain/value/weight.vo';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { EntityNotFound, Identity } from '@framework/domain';
import { GetManufacturingInstructionByMiCodeQuery } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction-by-mi-code/get-manufacturing-instruction-by-mi-code.query';
import { QueryBus } from '@nestjs/cqrs';

import { ResampleBomCommand } from './resample-bom.command';
import { ResampleBomHandler } from './resample-bom.handler';

const MI_ID = Identity.new().asString();
// The standard BOM the rejected daily BOM is pinned to, and a newer one of
// the same MI, current since.
const PINNED_STANDARD_BOM_ID = Identity.new().asString();
const CURRENT_STANDARD_BOM_ID = Identity.new().asString();

function makeSut(
  currentStandardBomId: string | null = CURRENT_STANDARD_BOM_ID,
) {
  const queryBus = new StubQueryBus();
  const unitOfWork = new ImmediateUnitOfWork();
  stubManufacturingInstructions(
    queryBus,
    [
      {
        id: MI_ID,
        miCode: '0001',
        productId: 'product-1',
        productName: 'Product 1',
        productCode: 'P-1',
        standardLength: 305,
        currentStandardBomId,
        components: [
          {
            componentId: 'component-1',
            name: 'مغزی',
            materials: [{ materialId: 'material-1', name: 'مس' }],
          },
        ],
      },
    ],
    unitOfWork,
  );
  const bomRepository = new InMemoryBomRepository();
  const sut = new ResampleBomHandler(
    bomRepository,
    new BomCompositionFactory(queryBus as unknown as QueryBus),
    unitOfWork,
  );
  return { sut, bomRepository, queryBus };
}

function seedBom(
  bomRepository: InMemoryBomRepository,
  {
    trackingNumber = 'TRK-6002',
    status = ApprovalStatus.Rejected,
    registeredAt = undefined as Date | undefined,
  } = {},
): Bom {
  const bom = Bom.registerUnsampled(
    MiClone.of({
      manufacturingInstructionId: Identity.fromString(MI_ID),
      miCode: '0001',
      productName: 'Product 1',
      productCode: 'P-1',
      standardLength: 305,
    }),
    Identity.fromString(PINNED_STANDARD_BOM_ID),
    OrderNumber.fromString('ORD-5002'),
    TrackingNumber.fromString(trackingNumber),
    'نمونه اول',
    'نیکروش',
    [
      BomComponentLine.of(Identity.fromString('component-1'), 'مغزی', [
        BomMaterialLine.of(
          Identity.fromString('material-1'),
          'مس',
          Weight.ofGrams(170),
        ),
      ]),
    ],
  );
  if (status === ApprovalStatus.Approved) {
    bom.approve('مصطفی');
  }
  if (status === ApprovalStatus.Rejected) {
    bom.reject('مصطفی', 'وزن مس خارج از محدوده است');
  }
  return bomRepository.seed(bom, registeredAt);
}

function resample(
  source: Bom,
  components: SampledComponentInput[] = [
    {
      componentId: 'component-1',
      materials: [{ materialId: 'material-1', sampleWeight: 152 }],
    },
  ],
): ResampleBomCommand {
  return new ResampleBomCommand(
    source.id,
    SampleLength.ofCentimetres(100),
    components,
    undefined,
    'یاشار',
  );
}

describe('ResampleBomHandler', () => {
  it('refuses a sample weight whose weight per metre rounds to nothing', async () => {
    const { sut, bomRepository } = makeSut();
    const source = seedBom(bomRepository);

    await expect(
      sut.execute(
        new ResampleBomCommand(
          source.id,
          SampleLength.ofCentimetres(100),
          [
            {
              componentId: 'component-1',
              materials: [{ materialId: 'material-1', sampleWeight: 0.001 }],
            },
          ],
          undefined,
          'یاشار',
        ),
      ),
    ).rejects.toBeInstanceOf(MaterialWeightTooSmall);
  });

  it('registers the new sample’s weights per metre, computed from its sample weights and length, and keeps its length', async () => {
    const { sut, bomRepository } = makeSut();
    const source = seedBom(bomRepository);

    const id = await sut.execute(
      new ResampleBomCommand(
        source.id,
        SampleLength.ofCentimetres(30),
        [
          {
            componentId: 'component-1',
            materials: [{ materialId: 'material-1', sampleWeight: 7 }],
          },
        ],
        undefined,
        'یاشار',
      ),
    );

    const resampled = await bomRepository.get(id);
    // Exact, not `toBeCloseTo`: the stored weight must be free of float noise.
    expect({
      weight: resampled.components()[0].materials()[0].grams(),
    }).toEqual({ weight: 23.33 });
    expect(resampled.sampleLength()?.centimetres()).toBe(30);
  });

  it('registers a new pending daily BOM with the rejected one’s order number, tracking number and MI code, and the new weights', async () => {
    const { sut, bomRepository } = makeSut();
    const source = seedBom(bomRepository);

    const id = await sut.execute(
      new ResampleBomCommand(
        source.id,
        SampleLength.ofCentimetres(100),
        [
          {
            componentId: 'component-1',
            materials: [{ materialId: 'material-1', sampleWeight: 152 }],
          },
        ],
        'نمونه دوم',
        'یاشار',
      ),
    );

    const resampled = await bomRepository.get(id);
    expect(resampled.id.equals(source.id)).toBe(false);
    expect(resampled.orderNumber().asString()).toBe('ORD-5002');
    expect(resampled.trackingNumber().asString()).toBe('TRK-6002');
    expect(resampled.miCode()).toBe('0001');
    expect(resampled.manufacturingInstructionId().asString()).toBe(MI_ID);
    expect(resampled.description()).toBe('نمونه دوم');
    expect(resampled.registeredBy()).toBe('یاشار');
    expect(resampled.approvalStatus()).toBe(ApprovalStatus.Pending);
    expect(resampled.components()).toEqual([
      BomComponentLine.of(Identity.fromString('component-1'), 'مغزی', [
        BomMaterialLine.of(
          Identity.fromString('material-1'),
          'مس',
          Weight.ofGrams(152),
        ),
      ]),
    ]);
  });

  // Review: the MI read FOR SHARE in the unit of work that saves the
  // re-sample, as registering a daily BOM reads it.
  it('clones the composition from the rejected daily BOM’s MI, read FOR SHARE', async () => {
    const { sut, bomRepository, queryBus } = makeSut();
    const source = seedBom(bomRepository);

    await sut.execute(resample(source));

    expect(queryBus.executedQueries).toEqual([
      new GetManufacturingInstructionByMiCodeQuery('0001', true),
    ]);
  });

  // ADR 0011: a re-sample is measured against the standard BOM current when
  // it is taken, not the one the rejected daily BOM was pinned to.
  it('pins the new daily BOM to its MI’s current standard BOM', async () => {
    const { sut, bomRepository } = makeSut();
    const source = seedBom(bomRepository);

    const id = await sut.execute(resample(source));

    const resampled = await bomRepository.get(id);
    expect(resampled.standardBomId()?.asString()).toBe(CURRENT_STANDARD_BOM_ID);
    expect(source.standardBomId()?.asString()).toBe(PINNED_STANDARD_BOM_ID);
  });

  it('leaves the rejected daily BOM as it was', async () => {
    const { sut, bomRepository } = makeSut();
    const source = seedBom(bomRepository);

    await sut.execute(resample(source));

    const unchanged = await bomRepository.get(source.id);
    expect(unchanged.approvalStatus()).toBe(ApprovalStatus.Rejected);
    expect(unchanged.managementNote()).toBe('وزن مس خارج از محدوده است');
    expect(bomRepository.timesSaved(source.id)).toBe(0);
  });

  it('re-samples a rejected re-sample again, since it is now the latest of its tracking number', async () => {
    const { sut, bomRepository } = makeSut();
    const first = seedBom(bomRepository);
    const latest = seedBom(bomRepository);

    const id = await sut.execute(resample(latest));

    const registered = await bomRepository.list();
    expect(registered.map((bom) => bom.id)).toEqual([first.id, latest.id, id]);
  });

  it.each([ApprovalStatus.Approved, ApprovalStatus.Pending])(
    'refuses to re-sample a daily BOM that is %s, registering nothing',
    async (status) => {
      const { sut, bomRepository } = makeSut();
      const source = seedBom(bomRepository, { status });

      await expect(sut.execute(resample(source))).rejects.toBeInstanceOf(
        BomNotResamplable,
      );
      expect(await bomRepository.list()).toHaveLength(1);
    },
  );

  it('refuses to re-sample a rejected daily BOM once another was registered after it for the same tracking number', async () => {
    const { sut, bomRepository } = makeSut();
    const source = seedBom(bomRepository);
    seedBom(bomRepository, { status: ApprovalStatus.Pending });

    await expect(sut.execute(resample(source))).rejects.toBeInstanceOf(
      BomNotResamplable,
    );
    expect(await bomRepository.list()).toHaveLength(2);
  });

  it('re-samples a rejected daily BOM when the other one of its tracking number was registered earlier, whatever order they were stored in', async () => {
    const { sut, bomRepository } = makeSut();
    const source = seedBom(bomRepository, {
      registeredAt: new Date('2026-10-27T10:00:00.000Z'),
    });
    seedBom(bomRepository, {
      status: ApprovalStatus.Pending,
      registeredAt: new Date('2026-10-27T09:00:00.000Z'),
    });

    await sut.execute(resample(source));

    expect(await bomRepository.list()).toHaveLength(3);
  });

  it('re-samples a rejected daily BOM when only other tracking numbers were registered after it', async () => {
    const { sut, bomRepository } = makeSut();
    const source = seedBom(bomRepository);
    seedBom(bomRepository, { trackingNumber: 'TRK-9999' });

    await sut.execute(resample(source));

    expect(await bomRepository.list()).toHaveLength(3);
  });

  it('refuses a re-sample with no components, as a registration does', async () => {
    const { sut, bomRepository } = makeSut();
    const source = seedBom(bomRepository);

    await expect(sut.execute(resample(source, []))).rejects.toBeInstanceOf(
      BomMustHaveAtLeastOneComponent,
    );
  });

  it('refuses to re-sample a daily BOM that does not exist', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(
        new ResampleBomCommand(
          Identity.new(),
          SampleLength.ofCentimetres(100),
          [],
          undefined,
          'یاشار',
        ),
      ),
    ).rejects.toBeInstanceOf(EntityNotFound);
  });
});
