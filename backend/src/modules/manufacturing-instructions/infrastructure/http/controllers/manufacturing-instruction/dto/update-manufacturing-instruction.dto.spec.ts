import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { UpdateManufacturingInstructionDto } from './update-manufacturing-instruction.dto';

const ID_1 = '550e8400-e29b-41d4-a716-446655440001';
const ID_2 = '550e8400-e29b-41d4-a716-446655440002';
const ID_3 = '550e8400-e29b-41d4-a716-446655440003';

async function refusedProperties(body: Record<string, unknown>) {
  const errors = await validate(
    plainToInstance(UpdateManufacturingInstructionDto, body),
    { whitelist: true, forbidNonWhitelisted: true },
  );
  return errors.map((error) => error.property);
}

describe('UpdateManufacturingInstructionDto', () => {
  it('accepts an empty edit, every field left as it is', async () => {
    expect(await refusedProperties({})).toEqual([]);
  });

  it('accepts a correction replacing a line, with its standard weights and the confirmation', async () => {
    expect(
      await refusedProperties({
        miCode: 'MI-101',
        standardLength: 500,
        productId: ID_1,
        components: [
          {
            componentId: ID_2,
            replacesComponentId: ID_1,
            materials: [{ materialId: ID_3, replacesMaterialId: ID_2 }],
          },
        ],
        standardWeights: [
          {
            standardBomId: ID_1,
            componentId: ID_2,
            materialId: ID_3,
            weight: 12.5,
          },
        ],
        applyToRelatedRecords: true,
      }),
    ).toEqual([]);
  });

  it.each([
    ['standardLength', 0],
    ['miCode', ''],
    ['components', []],
    [
      'standardWeights',
      [{ standardBomId: ID_1, componentId: ID_2, materialId: ID_3, weight: 0 }],
    ],
    ['applyToRelatedRecords', 'yes'],
  ])('refuses %s set to %p', async (property, value) => {
    expect(await refusedProperties({ [property]: value })).toEqual([property]);
  });
});
