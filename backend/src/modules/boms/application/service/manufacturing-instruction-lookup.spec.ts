import { OrderMiCodeNotFound } from '@boms/application/exceptions';
import { stubManufacturingInstructions } from '@boms/application/support/stub-manufacturing-instructions';
import { StubQueryBus } from '@boms/application/support/stub-query-bus';
import { QueryBus } from '@nestjs/cqrs';

import { ManufacturingInstructionLookup } from './manufacturing-instruction-lookup';

function makeSut(...miCodes: string[]) {
  return makeSutWith(new StubQueryBus(), ...miCodes);
}

function makeSutWith(queryBus: StubQueryBus, ...miCodes: string[]) {
  stubManufacturingInstructions(
    queryBus,
    miCodes.map((miCode) => ({
      id: `mi-${miCode}`,
      miCode,
      productId: 'product-cable-2.5',
      productName: 'کابل 2.5',
      productCode: 'P-1',
      // An MI without a standard BOM is assignable.
      currentStandardBomId: null,
    })),
  );
  return new ManufacturingInstructionLookup(queryBus as unknown as QueryBus);
}

describe('ManufacturingInstructionLookup', () => {
  // Review: an MI deleted while an order is given it either refuses the
  // delete (the order is its dependent) or waits and the MI code is not
  // found — never an order line naming an MI that is gone.
  it('reads every MI held FOR SHARE, for the unit of work that saves the order', async () => {
    const queryBus = new StubQueryBus();
    const sut = makeSutWith(queryBus, '1001', '1002');

    await sut.assignable(['1001', '1002']);

    expect(queryBus.executedQueries).toEqual([
      expect.objectContaining({ miCode: '1001', forShare: true }),
      expect.objectContaining({ miCode: '1002', forShare: true }),
    ]);
  });

  it('resolves each MI code to the MI it names, with its product, in the order given', async () => {
    const sut = makeSut('1001', '1002');

    const miCodes = await sut.assignable(['1002', '۱۰۰۱']);

    expect(
      miCodes.map((miCode) => [
        miCode.manufacturingInstructionId().asString(),
        miCode.miCode(),
        miCode.productId().asString(),
        miCode.productName(),
        miCode.productCode(),
      ]),
    ).toEqual([
      ['mi-1002', '1002', 'product-cable-2.5', 'کابل 2.5', 'P-1'],
      ['mi-1001', '1001', 'product-cable-2.5', 'کابل 2.5', 'P-1'],
    ]);
  });

  it('refuses an MI code no MI has, naming it as typed', async () => {
    const sut = makeSut('1001');

    const refusal = sut.assignable(['1001', '9999']);

    await expect(refusal).rejects.toBeInstanceOf(OrderMiCodeNotFound);
    await expect(refusal).rejects.toMatchObject({ miCode: '9999' });
  });

  it('passes any other failure on', async () => {
    const queryBus = new StubQueryBus();
    queryBus.rejectWith(
      'GetManufacturingInstructionByMiCodeQuery',
      new Error('connection lost'),
    );
    const sut = new ManufacturingInstructionLookup(
      queryBus as unknown as QueryBus,
    );

    await expect(sut.assignable(['1001'])).rejects.toThrow('connection lost');
  });
});
