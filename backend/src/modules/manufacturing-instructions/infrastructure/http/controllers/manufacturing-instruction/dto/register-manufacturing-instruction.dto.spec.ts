import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { RegisterManufacturingInstructionDto } from './register-manufacturing-instruction.dto';

const PRODUCT_ID = '550e8400-e29b-41d4-a716-446655440000';
const COMPONENT_ID = '550e8400-e29b-41d4-a716-446655440001';
const MATERIAL_ID = '550e8400-e29b-41d4-a716-446655440002';

function body(overrides: Record<string, unknown> = {}) {
  return {
    productId: PRODUCT_ID,
    miCode: 'MI-100',
    standardLength: 305,
    components: [{ componentId: COMPONENT_ID, materialIds: [MATERIAL_ID] }],
    ...overrides,
  };
}

async function refusedProperties(overrides: Record<string, unknown> = {}) {
  const errors = await validate(
    plainToInstance(RegisterManufacturingInstructionDto, body(overrides)),
    { whitelist: true, forbidNonWhitelisted: true },
  );
  return errors.map((error) => error.property);
}

describe('RegisterManufacturingInstructionDto', () => {
  it('accepts a product, an MI code, a standard length and its composition', async () => {
    expect(await refusedProperties()).toEqual([]);
  });

  it('accepts a standard length between zero and one', async () => {
    expect(await refusedProperties({ standardLength: 0.5 })).toEqual([]);
  });

  it.each([0, -1])(
    'refuses a standard length of %s',
    async (standardLength) => {
      expect(await refusedProperties({ standardLength })).toEqual([
        'standardLength',
      ]);
    },
  );

  it('refuses an empty MI code', async () => {
    expect(await refusedProperties({ miCode: '' })).toEqual(['miCode']);
  });

  it('refuses a composition without components', async () => {
    expect(await refusedProperties({ components: [] })).toEqual(['components']);
  });

  it('refuses a component without materials', async () => {
    expect(
      await refusedProperties({
        components: [{ componentId: COMPONENT_ID, materialIds: [] }],
      }),
    ).toEqual(['components']);
  });

  it('refuses a product that is not an id', async () => {
    expect(await refusedProperties({ productId: 'P-1' })).toEqual([
      'productId',
    ]);
  });
});
