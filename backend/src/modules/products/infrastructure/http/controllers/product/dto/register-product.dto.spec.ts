import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { RegisterProductDto } from './register-product.dto';

async function fieldsWithErrors(
  body: Record<string, unknown>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(RegisterProductDto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

const product = {
  name: 'LEGRAND',
};

// Issue #141: how its full name is made, and a name that may be empty.
describe('RegisterProductDto — its naming', () => {
  it("accepts no naming, 'path' and 'manual'; refuses anything else", async () => {
    expect(await fieldsWithErrors(product)).toEqual([]);
    expect(await fieldsWithErrors({ ...product, naming: 'path' })).toEqual([]);
    expect(await fieldsWithErrors({ ...product, naming: 'manual' })).toEqual(
      [],
    );
    expect(await fieldsWithErrors({ ...product, naming: 'folder' })).toEqual([
      'naming',
    ]);
  });

  it('accepts an empty name — a product named by its folders alone', async () => {
    expect(await fieldsWithErrors({ ...product, name: '' })).toEqual([]);
  });

  it('still requires a name, as text', async () => {
    expect(await fieldsWithErrors({})).toEqual(['name']);
    expect(await fieldsWithErrors({ ...product, name: 7 })).toEqual(['name']);
  });
});

// Issue #148: the system gives it its code.
describe('RegisterProductDto — no code', () => {
  it('refuses a code', async () => {
    expect(await fieldsWithErrors({ ...product, code: '07' })).toEqual([
      'code',
    ]);
  });
});

// ADR 0011: the recipe is the MI's (`RegisterManufacturingInstructionDto`);
// a product is registered without one.
describe('RegisterProductDto — no composition', () => {
  it('refuses components', async () => {
    expect(
      await fieldsWithErrors({
        ...product,
        components: [{ name: 'هادی', materials: [{ name: 'مس' }] }],
      }),
    ).toEqual(['components']);
  });
});
