import {
  BomComponentMustHaveAtLeastOneMaterial,
  BomManufacturingInstructionNotFound,
  BomMustHaveAtLeastOneComponent,
  BomOrderNotDefined,
} from '@boms/application/exceptions';
import { BomCompositionFactory } from '@boms/application/service/bom-composition.factory';
import { InMemoryBomRepository } from '@boms/application/support/in-memory-bom-repository';
import { InMemoryOrderRepository } from '@boms/application/support/in-memory-order-repository';
import { stubManufacturingInstructions } from '@boms/application/support/stub-manufacturing-instructions';
import { StubQueryBus } from '@boms/application/support/stub-query-bus';
import { BomMiCodeNotInOrder } from '@boms/domain/exceptions/bom-mi-code-not-in-order.exception';
import { BomMiCodeRequired } from '@boms/domain/exceptions/bom-mi-code-required.exception';
import { MaterialWeightTooSmall } from '@boms/domain/exceptions/material-weight-too-small.exception';
import { Order } from '@boms/domain/order.aggregate';
import { OrderMiCode } from '@boms/domain/value/order-mi-code.vo';
import { OrderNumber } from '@boms/domain/value/order-number.vo';
import { SampleLength } from '@boms/domain/value/sample-length.vo';
import { TrackingNumber } from '@boms/domain/value/tracking-number.vo';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { EntityNotFound, Identity } from '@framework/domain';
import { GetManufacturingInstructionByMiCodeQuery } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction-by-mi-code/get-manufacturing-instruction-by-mi-code.query';
import { QueryBus } from '@nestjs/cqrs';

import { RegisterBomCommand } from './register-bom.command';
import { RegisterBomHandler } from './register-bom.handler';

const COMPONENTS = [
  {
    componentId: 'component-1',
    materials: [{ materialId: 'material-1', sampleWeight: 150 }],
  },
];

/** MI `miCode`, its current standard BOM `standard-bom-<miCode>` unless given. */
function mi(
  miCode: string,
  currentStandardBomId: string | null = `standard-bom-${miCode}`,
) {
  return {
    id: `mi-${miCode}`,
    miCode,
    productId: 'product-1',
    productName: 'Product 1',
    productCode: 'P-1',
    standardLength: 305,
    currentStandardBomId,
    components: [
      {
        componentId: 'component-1',
        name: 'Bolt',
        materials: [{ materialId: 'material-1', name: 'Steel Rod' }],
      },
    ],
  };
}

function assigned(miCode: string): OrderMiCode {
  return OrderMiCode.of(
    Identity.fromString(`mi-${miCode}`),
    miCode,
    Identity.fromString('product-1'),
    'Product 1',
    'P-1',
  );
}

function makeSut() {
  const queryBus = new StubQueryBus();
  const unitOfWork = new ImmediateUnitOfWork();
  stubManufacturingInstructions(
    queryBus,
    [
      mi('1234'),
      mi('1235'),
      mi('1236'),
      // MI 1237 has no standard BOM yet.
      mi('1237', null),
    ],
    unitOfWork,
  );
  const bomRepository = new InMemoryBomRepository();
  const orderRepository = new InMemoryOrderRepository();
  // SO-1234 assigns one MI code, SO-2000 two.
  orderRepository.seed(
    Order.define(OrderNumber.fromString('SO-1234'), [assigned('1234')]),
  );
  orderRepository.seed(
    Order.define(OrderNumber.fromString('SO-2000'), [
      assigned('1234'),
      assigned('1235'),
    ]),
  );
  orderRepository.seed(
    Order.define(OrderNumber.fromString('SO-3000'), [assigned('1237')]),
  );
  const compositionFactory = new BomCompositionFactory(
    queryBus as unknown as QueryBus,
  );
  const sut = new RegisterBomHandler(
    bomRepository,
    orderRepository,
    compositionFactory,
    unitOfWork,
  );
  return { sut, bomRepository, queryBus };
}

function registration(
  standardBomMiCode: string | undefined,
  orderNumber = 'SO-1234',
  components = COMPONENTS,
  sampleCentimetres = 100,
): RegisterBomCommand {
  return new RegisterBomCommand(
    standardBomMiCode,
    OrderNumber.fromString(orderNumber),
    TrackingNumber.fromString('TN-5678'),
    undefined,
    SampleLength.ofCentimetres(sampleCentimetres),
    components,
    'Sina',
  );
}

describe('RegisterBomHandler', () => {
  // Review: pinned to the MI's current standard BOM read FOR SHARE in the
  // unit of work that saves it — a standard BOM registered meanwhile is
  // either read as current, or waits and late-pins it.
  it('reads its MI held FOR SHARE inside the unit of work that saves it', async () => {
    const { sut, queryBus } = makeSut();

    await sut.execute(registration('1234'));

    expect(queryBus.executedQueries).toContainEqual(
      expect.objectContaining({ miCode: '1234', forShare: true }) as unknown,
    );
  });

  it("registers a new BOM, cloning its MI's composition and attaching the given weight, pinned to the MI's current standard BOM", async () => {
    const { sut, bomRepository } = makeSut();

    const result = await sut.execute(registration('1234'));

    expect(result.standardBomId).toBe('standard-bom-1234');
    expect(result.manufacturingInstructionId).toBe('mi-1234');
    expect(result.miCode).toBe('1234');
    expect(result.orderNumber).toBe('SO-1234');
    expect(result.trackingNumber).toBe('TN-5678');
    expect(result.components).toEqual([
      {
        id: 'component-1',
        name: 'Bolt',
        materials: [{ id: 'material-1', name: 'Steel Rod', weight: 150 }],
      },
    ]);
    const saved = await bomRepository.get(Identity.fromString(result.id));
    expect(saved.orderNumber().asString()).toBe('SO-1234');
    expect(saved.miCode()).toBe('1234');
    expect(saved.productName()).toBe('Product 1');
    expect(saved.standardLength()).toBe(305);
    expect(saved.registeredBy()).toBe('Sina');
  });

  it('registers a BOM of an MI without a standard BOM, unpinned until one is registered', async () => {
    const { sut, bomRepository } = makeSut();

    const result = await sut.execute(registration(undefined, 'SO-3000'));

    expect(result.standardBomId).toBeNull();
    const saved = await bomRepository.get(Identity.fromString(result.id));
    expect(saved.manufacturingInstructionId().asString()).toBe('mi-1237');
    expect(saved.standardBomId()).toBeNull();
  });

  it('stores each weight per metre, computed from the sample weight and the sample length', async () => {
    const { sut, bomRepository } = makeSut();
    const fiveGramsSample = [
      {
        componentId: 'component-1',
        materials: [{ materialId: 'material-1', sampleWeight: 5 }],
      },
    ];

    const result = await sut.execute(
      registration('1234', 'SO-1234', fiveGramsSample, 25),
    );

    expect(result.components[0].materials[0].weight).toBe(20);
    expect(result.sampleLength).toBe(25);
    const saved = await bomRepository.get(Identity.fromString(result.id));
    expect(saved.components()[0].materials()[0].grams()).toBe(20);
    expect(saved.sampleLength()?.centimetres()).toBe(25);
  });

  it('refuses a sample weight whose weight per metre rounds to nothing, registering nothing', async () => {
    const { sut, bomRepository } = makeSut();
    const tinySample = [
      {
        componentId: 'component-1',
        materials: [{ materialId: 'material-1', sampleWeight: 0.001 }],
      },
    ];

    await expect(
      sut.execute(registration('1234', 'SO-1234', tinySample, 100)),
    ).rejects.toBeInstanceOf(MaterialWeightTooSmall);
    expect(
      await bomRepository.listByOrderNumber(OrderNumber.fromString('SO-1234')),
    ).toEqual([]);
  });

  it('rejects registering a BOM with no components', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(registration('1234', 'SO-1234', [])),
    ).rejects.toBeInstanceOf(BomMustHaveAtLeastOneComponent);
  });

  it('rejects registering a BOM whose component has no materials', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(
        registration('1234', 'SO-1234', [
          { componentId: 'component-1', materials: [] },
        ]),
      ),
    ).rejects.toBeInstanceOf(BomComponentMustHaveAtLeastOneMaterial);
  });

  it("rejects registering a BOM against an order's MI code whose MI no longer resolves", async () => {
    const { sut, queryBus } = makeSut();
    queryBus.rejectWith(
      GetManufacturingInstructionByMiCodeQuery.name,
      EntityNotFound.withId(Identity.new()),
    );

    await expect(sut.execute(registration('1234'))).rejects.toBeInstanceOf(
      BomManufacturingInstructionNotFound,
    );
  });

  describe('only for a defined order, with one of its MI codes (issue #101)', () => {
    it('takes the MI code of an order that has one when none is chosen', async () => {
      const { sut, bomRepository } = makeSut();

      const result = await sut.execute(registration());

      const saved = await bomRepository.get(Identity.fromString(result.id));
      expect(saved.miCode()).toBe('1234');
      expect(saved.standardBomId()?.asString()).toBe('standard-bom-1234');
    });

    it('registers with the chosen one of several MI codes, Persian digits too', async () => {
      const { sut, bomRepository } = makeSut();

      const result = await sut.execute(registration('۱۲۳۵', 'SO-2000'));

      const saved = await bomRepository.get(Identity.fromString(result.id));
      expect(saved.miCode()).toBe('1235');
      expect(saved.standardBomId()?.asString()).toBe('standard-bom-1235');
    });

    it('refuses no MI code chosen for an order with several', async () => {
      const { sut, bomRepository } = makeSut();

      await expect(
        sut.execute(registration(undefined, 'SO-2000')),
      ).rejects.toBeInstanceOf(BomMiCodeRequired);
      expect(await bomRepository.list()).toEqual([]);
    });

    it('refuses an MI code the order does not have, though an MI does', async () => {
      const { sut, bomRepository } = makeSut();

      await expect(sut.execute(registration('1236'))).rejects.toBeInstanceOf(
        BomMiCodeNotInOrder,
      );
      expect(await bomRepository.list()).toEqual([]);
    });

    it('refuses an order number no order has', async () => {
      const { sut, bomRepository } = makeSut();

      await expect(
        sut.execute(registration('1234', 'ORD-6001')),
      ).rejects.toBeInstanceOf(BomOrderNotDefined);
      expect(await bomRepository.list()).toEqual([]);
    });

    it('finds the order typed with Persian digits, storing English ones', async () => {
      const { sut, bomRepository } = makeSut();

      const result = await sut.execute(registration(undefined, 'SO-۱۲۳۴'));

      const saved = await bomRepository.get(Identity.fromString(result.id));
      expect(saved.orderNumber().asString()).toBe('SO-1234');
    });
  });
});
