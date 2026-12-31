import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { ClassifyProductDto } from './classify-product.dto';

const ID = '550e8400-e29b-41d4-a716-446655440001';

async function fieldsWithErrors(
  body: Record<string, unknown>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(ClassifyProductDto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

const classification = {
  familyId: ID,
  values: [{ attributeId: ID, valueId: ID }],
};

describe('ClassifyProductDto', () => {
  it('takes a family and values, and a naming, a name and the confirmation if given', async () => {
    expect(await fieldsWithErrors(classification)).toEqual([]);
    expect(
      await fieldsWithErrors({
        ...classification,
        naming: 'manual',
        name: 'ویژه',
        applyToRelatedRecords: true,
      }),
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
    ['applyToRelatedRecords', { applyToRelatedRecords: 'yes' }],
  ])('refuses a wrong %s: %p', async (field, wrong) => {
    expect(await fieldsWithErrors({ ...classification, ...wrong })).toEqual([
      field,
    ]);
  });

  // The system's to give.
  it.each(['code', 'folderId'])('refuses %s', async (field) => {
    expect(
      await fieldsWithErrors({ ...classification, [field]: null }),
    ).toEqual([field]);
  });
});
