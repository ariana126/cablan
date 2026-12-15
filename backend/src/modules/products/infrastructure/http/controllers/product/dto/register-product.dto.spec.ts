import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { RegisterProductDto } from './register-product.dto';

const ID = '550e8400-e29b-41d4-a716-446655440001';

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
  familyId: ID,
  values: [{ attributeId: ID, valueId: ID }],
};

describe('RegisterProductDto', () => {
  it('takes a family and values, a naming and a name if given', async () => {
    expect(await fieldsWithErrors(product)).toEqual([]);
    expect(await fieldsWithErrors({ ...product, naming: 'automatic' })).toEqual(
      [],
    );
    expect(
      await fieldsWithErrors({ ...product, naming: 'manual', name: 'ویژه' }),
    ).toEqual([]);
  });

  it.each([
    ['familyId', { familyId: 'x' }],
    ['familyId', { familyId: undefined }],
    ['values', { values: undefined }],
    ['values', { values: [{ attributeId: ID }] }],
    ['naming', { naming: 'path' }],
    ['naming', { naming: null }],
    ['name', { name: 7 }],
    ['name', { name: null }],
  ])('refuses a wrong %s: %p', async (field, wrong) => {
    expect(await fieldsWithErrors({ ...product, ...wrong })).toEqual([field]);
  });

  // The system's to give (issues #148, #149), and the MI's (ADR 0011).
  it.each(['code', 'folderId', 'components'])('refuses %s', async (field) => {
    expect(await fieldsWithErrors({ ...product, [field]: null })).toEqual([
      field,
    ]);
  });
});
