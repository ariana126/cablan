import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { RegisterStandardBomDto } from './register-standard-bom.dto';

function body(standardLength: number, weight: number) {
  return {
    productId: 'p',
    miCode: '1234',
    standardLength,
    active: true,
    components: [
      { componentId: 'c', materials: [{ materialId: 'm', weight }] },
    ],
  };
}

async function isValid(standardLength: number, weight: number) {
  const errors = await validate(
    plainToInstance(RegisterStandardBomDto, body(standardLength, weight)),
  );
  return errors.length === 0;
}

describe('RegisterStandardBomDto numeric fields', () => {
  it('accepts a standard length and weight between zero and one', async () => {
    expect(await isValid(0.1, 0.1)).toBe(true);
  });

  it.each([0, -1, -0.1])('rejects a standard length of %s', async (value) => {
    expect(await isValid(value, 150)).toBe(false);
  });

  it.each([0, -1, -0.1])('rejects a weight of %s', async (value) => {
    expect(await isValid(305, value)).toBe(false);
  });
});

// The global ValidationPipe runs with `whitelist` and `forbidNonWhitelisted`
// (configure-app.ts), so a property the DTO does not declare is a 400.
describe('RegisterStandardBomDto without a brand (issue #142)', () => {
  it('refuses a body that still carries a brand', async () => {
    const errors = await validate(
      plainToInstance(RegisterStandardBomDto, {
        ...body(305, 150),
        brand: 'Legrand',
      }),
      { whitelist: true, forbidNonWhitelisted: true },
    );

    expect(errors.map((error) => error.property)).toEqual(['brand']);
  });
});
