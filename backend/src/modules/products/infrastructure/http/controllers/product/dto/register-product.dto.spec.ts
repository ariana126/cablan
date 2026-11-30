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
  code: '7',
  components: [{ name: 'هادی', materials: [{ name: 'مس' }] }],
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
    expect(
      await fieldsWithErrors({ code: '7', components: product.components }),
    ).toEqual(['name']);
    expect(await fieldsWithErrors({ ...product, name: 7 })).toEqual(['name']);
  });
});
