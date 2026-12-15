import { ClassConstructor, plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { RegisterProductAttributeDto } from './product-attribute/dto/register-product-attribute.dto';
import { RenameProductAttributeValueDto } from './product-attribute/dto/rename-product-attribute-value.dto';
import { AddProductFamilyAttributeDto } from './product-family/dto/add-product-family-attribute.dto';
import { RegisterProductFamilyDto } from './product-family/dto/register-product-family.dto';
import { SetAllowedValuesDto } from './product-family/dto/set-allowed-values.dto';
import { UpdateProductFamilyDto } from './product-family/dto/update-product-family.dto';

const ID = '550e8400-e29b-41d4-a716-446655440001';

async function fieldsWithErrors(
  dto: ClassConstructor<object>,
  body: object,
): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

// A bad body must be a 400 on its field, never a value object's 500.
describe('the bodies of attributes and families', () => {
  it('take a name trimmed, and refuse one of spaces alone', async () => {
    expect(
      plainToInstance(RegisterProductAttributeDto, { name: ' مارک ' }).name,
    ).toBe('مارک');
    for (const name of [' ', '', null, undefined, 7]) {
      expect(
        await fieldsWithErrors(RegisterProductAttributeDto, { name }),
      ).toEqual(['name']);
    }
  });

  it('take confirmed as a boolean only', async () => {
    const body = { name: 'مس' };

    expect(
      await fieldsWithErrors(RenameProductAttributeValueDto, body),
    ).toEqual([]);
    expect(
      await fieldsWithErrors(RenameProductAttributeValueDto, {
        ...body,
        confirmed: 'true',
      }),
    ).toEqual(['confirmed']);
  });

  it.each([
    [RegisterProductFamilyDto, { name: 'کابل', attributeIds: [] }, []],
    [
      RegisterProductFamilyDto,
      { name: 'کابل', attributeIds: ['x'], nameOrder: null },
      ['attributeIds', 'nameOrder'],
    ],
    [UpdateProductFamilyDto, {}, []],
    [
      UpdateProductFamilyDto,
      { name: null, treeOrder: null, nameOrder: ['x'] },
      ['name', 'treeOrder', 'nameOrder'],
    ],
    [SetAllowedValuesDto, { attributeId: ID, branch: null, values: null }, []],
    [
      SetAllowedValuesDto,
      {
        attributeId: ID,
        branch: [ID],
        values: [{ valueId: ID, showInName: false }],
      },
      [],
    ],
    [SetAllowedValuesDto, { attributeId: ID }, ['branch', 'values']],
    [
      SetAllowedValuesDto,
      { attributeId: ID, branch: ['x'], values: [{ valueId: ID }] },
      ['branch', 'values'],
    ],
    [
      SetAllowedValuesDto,
      { attributeId: ID, branch: null, values: ['x'] },
      ['values'],
    ],
    [
      AddProductFamilyAttributeDto,
      { attributeId: ID, position: 0, values: [], productValues: [] },
      [],
    ],
    [
      AddProductFamilyAttributeDto,
      {
        attributeId: ID,
        position: -1,
        values: [{ valueId: 'x', showInName: true }],
        productValues: [{ productId: ID }],
      },
      ['position', 'values', 'productValues'],
    ],
    [
      AddProductFamilyAttributeDto,
      { attributeId: ID, position: null },
      ['position', 'values', 'productValues'],
    ],
  ])('%p of %j is refused on %j', async (dto, body, fields) => {
    const refused = await fieldsWithErrors(dto, body);

    expect(new Set(refused)).toEqual(new Set(fields));
  });
});
