import { BomManufacturingInstructionNotFound } from '@boms/application/exceptions';
import { BomCompositionFactory } from '@boms/application/service/bom-composition.factory';
import { InMemoryBomRepository } from '@boms/application/support/in-memory-bom-repository';
import { stubManufacturingInstructions } from '@boms/application/support/stub-manufacturing-instructions';
import { StubQueryBus } from '@boms/application/support/stub-query-bus';
import { OrderNumber } from '@boms/domain/value/order-number.vo';
import { TrackingNumber } from '@boms/domain/value/tracking-number.vo';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { Identity } from '@framework/domain';
import { QueryBus } from '@nestjs/cqrs';

import { RegisterLegacyBomCommand } from './register-legacy-bom.command';
import { RegisterLegacyBomHandler } from './register-legacy-bom.handler';

function makeSut() {
  const queryBus = new StubQueryBus();
  const unitOfWork = new ImmediateUnitOfWork();
  stubManufacturingInstructions(
    queryBus,
    [
      {
        id: 'mi-0001',
        miCode: '0001',
        productId: 'product-1',
        productName: 'Product 1',
        currentStandardBomId: 'standard-bom-0001',
        components: [
          {
            componentId: 'component-1',
            name: 'Bolt',
            materials: [{ materialId: 'material-1', name: 'Steel Rod' }],
          },
        ],
      },
    ],
    unitOfWork,
  );
  const bomRepository = new InMemoryBomRepository();
  const sut = new RegisterLegacyBomHandler(
    bomRepository,
    new BomCompositionFactory(queryBus as unknown as QueryBus),
    unitOfWork,
  );
  return { sut, bomRepository };
}

function legacyRegistration(miCode: string): RegisterLegacyBomCommand {
  return new RegisterLegacyBomCommand(
    miCode,
    OrderNumber.fromString('ORD-5258'),
    TrackingNumber.fromString('TRK-3001'),
    undefined,
    [
      {
        componentId: 'component-1',
        materials: [{ materialId: 'material-1', weight: 3 }],
      },
    ],
    'نیکروش',
  );
}

// A daily BOM as registered before orders existed (issue #101): no order is
// defined for its order number, which only the test stack can still set up.
describe('RegisterLegacyBomHandler', () => {
  it('registers a daily BOM for an order number no order has', async () => {
    const { sut, bomRepository } = makeSut();

    const id = await sut.execute(legacyRegistration('۰۰۰۱'));

    const saved = await bomRepository.get(Identity.fromString(id));
    expect(saved.orderNumber().asString()).toBe('ORD-5258');
    expect(saved.miCode()).toBe('0001');
    expect(saved.manufacturingInstructionId().asString()).toBe('mi-0001');
    expect(saved.standardBomId()?.asString()).toBe('standard-bom-0001');
    expect(saved.registeredBy()).toBe('نیکروش');
  });

  it('registers it as before issue #143: no sample length, its weights stored as given', async () => {
    const { sut, bomRepository } = makeSut();

    const id = await sut.execute(legacyRegistration('0001'));

    const saved = await bomRepository.get(Identity.fromString(id));
    expect(saved.sampleLength()).toBeNull();
    expect(saved.components()[0].materials()[0].grams()).toBe(3);
  });

  it('still needs a standard BOM for its MI code', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(legacyRegistration('9999')),
    ).rejects.toBeInstanceOf(BomManufacturingInstructionNotFound);
  });
});
