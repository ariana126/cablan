import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { RegisterStandardBomDto } from './register-standard-bom.dto';

const MI_ID = '550e8400-e29b-41d4-a716-446655440000';
const COMPONENT_ID = '550e8400-e29b-41d4-a716-446655440001';
const MATERIAL_ID = '550e8400-e29b-41d4-a716-446655440002';

function body(overrides: Record<string, unknown> = {}) {
  return {
    manufacturingInstructionId: MI_ID,
    active: true,
    weights: [
      { componentId: COMPONENT_ID, materialId: MATERIAL_ID, weight: 150 },
    ],
    ...overrides,
  };
}

// The global ValidationPipe runs with `whitelist` and `forbidNonWhitelisted`
// (configure-app.ts), so a property the DTO does not declare is a 400.
async function refusedProperties(overrides: Record<string, unknown> = {}) {
  const errors = await validate(
    plainToInstance(RegisterStandardBomDto, body(overrides)),
    { whitelist: true, forbidNonWhitelisted: true },
  );
  return errors.map((error) => error.property);
}

// ADR 0011: a standard BOM weighs its MI's lines — its MI, flag,
// description and weights are all it is registered with.
describe('RegisterStandardBomDto', () => {
  it('accepts its MI, active flag and weights, a weight between zero and one included', async () => {
    expect(
      await refusedProperties({
        weights: [
          { componentId: COMPONENT_ID, materialId: MATERIAL_ID, weight: 0.1 },
        ],
      }),
    ).toEqual([]);
  });

  it.each([0, -1])('refuses a weight of %s', async (weight) => {
    expect(
      await refusedProperties({
        weights: [
          { componentId: COMPONENT_ID, materialId: MATERIAL_ID, weight },
        ],
      }),
    ).toEqual(['weights']);
  });

  it('requires the active flag, which has no default', async () => {
    expect(await refusedProperties({ active: undefined })).toEqual(['active']);
  });

  it('requires its MI as an id', async () => {
    expect(
      await refusedProperties({ manufacturingInstructionId: 'MI-100' }),
    ).toEqual(['manufacturingInstructionId']);
  });

  it.each(['productId', 'miCode', 'standardLength', 'components', 'brand'])(
    'refuses a body still carrying %s, now its MI’s',
    async (property) => {
      expect(await refusedProperties({ [property]: 'x' })).toEqual([property]);
    },
  );
});
