import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { UpdateStandardBomDto } from './update-standard-bom.dto';

async function refusedProperties(body: Record<string, unknown>) {
  const errors = await validate(plainToInstance(UpdateStandardBomDto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

// ADR 0011: an edit of a standard BOM changes its weights, description and
// «فعال» flag only. Its MI may be sent — the handler refuses another.
describe('UpdateStandardBomDto', () => {
  it('accepts an empty edit, each field left as it is', async () => {
    expect(await refusedProperties({})).toEqual([]);
  });

  it('accepts new weights, a description and the active flag', async () => {
    expect(
      await refusedProperties({
        active: false,
        description: 'اصلاح شده',
        weights: [
          {
            componentId: '550e8400-e29b-41d4-a716-446655440001',
            materialId: '550e8400-e29b-41d4-a716-446655440002',
            weight: 105,
          },
        ],
      }),
    ).toEqual([]);
  });

  // Weighing no line is a change of its lines: the handler refuses it — a
  // 409 on a standard BOM in use, the weight-missing 400 otherwise.
  it('accepts weighing no line at all, leaving the refusal to the edit', async () => {
    expect(await refusedProperties({ weights: [] })).toEqual([]);
  });

  it('accepts its MI, as an id', async () => {
    expect(
      await refusedProperties({
        manufacturingInstructionId: '550e8400-e29b-41d4-a716-446655440004',
      }),
    ).toEqual([]);
  });

  it.each(['miCode', 'standardLength', 'components', 'brand'])(
    'refuses %s',
    async (property) => {
      expect(await refusedProperties({ [property]: 'x' })).toEqual([property]);
    },
  );
});
