import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { SetTemporaryProductRegistrationDto } from '../../temporary-product-registration/dto/set-temporary-product-registration.dto';
import { RegisterTemporaryProductDto } from './register-temporary-product.dto';

async function fieldsWithErrors(
  dto: new () => object,
  body: Record<string, unknown>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

describe('RegisterTemporaryProductDto', () => {
  it('takes a name alone', async () => {
    expect(
      await fieldsWithErrors(RegisterTemporaryProductDto, { name: 'کابل NYY' }),
    ).toEqual([]);
  });

  it.each([{}, { name: null }, { name: 7 }])('refuses %p', async (body) => {
    expect(await fieldsWithErrors(RegisterTemporaryProductDto, body)).toEqual([
      'name',
    ]);
  });

  // The system's to give, or a classified product's.
  it.each(['code', 'folderId', 'familyId', 'values', 'naming'])(
    'refuses %s',
    async (field) => {
      expect(
        await fieldsWithErrors(RegisterTemporaryProductDto, {
          name: 'کابل NYY',
          [field]: '07',
        }),
      ).toEqual([field]);
    },
  );
});

describe('SetTemporaryProductRegistrationDto', () => {
  it.each([true, false])('takes %s', async (enabled) => {
    expect(
      await fieldsWithErrors(SetTemporaryProductRegistrationDto, { enabled }),
    ).toEqual([]);
  });

  it.each([{}, { enabled: null }, { enabled: 'false' }, { enabled: 0 }])(
    'refuses %p',
    async (body) => {
      expect(
        await fieldsWithErrors(SetTemporaryProductRegistrationDto, body),
      ).toEqual(['enabled']);
    },
  );
});
