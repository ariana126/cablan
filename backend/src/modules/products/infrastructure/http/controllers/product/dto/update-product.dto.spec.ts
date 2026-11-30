import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';

import { UpdateProductDto } from './update-product.dto';

const UUID = '550e8400-e29b-41d4-a716-446655440001';
const OTHER_UUID = '550e8400-e29b-41d4-a716-446655440002';

function errorsFor(body: Record<string, unknown>): Promise<ValidationError[]> {
  return validate(plainToInstance(UpdateProductDto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
}

// The product tree made `code` required on every edit.
function withComponent(component: Record<string, unknown>) {
  return errorsFor({ code: '7', components: [{ name: 'مغزی', ...component }] });
}

function withMaterial(material: Record<string, unknown>) {
  return withComponent({ materials: [{ name: 'قلع', ...material }] });
}

// Issue #136: the System Admin's correction of a product's composition in use
// — `replacesId` on component and material entries, `standardWeights` on an
// added material.
describe('UpdateProductDto — composition correction entries', () => {
  it('accepts an added material with a standard weight for each standard BOM', async () => {
    expect(
      await withMaterial({
        standardWeights: [
          { standardBomId: UUID, weight: 20 },
          { standardBomId: OTHER_UUID, weight: 25.5 },
        ],
      }),
    ).toHaveLength(0);
  });

  it('accepts a component replacing another and a material replacing another', async () => {
    expect(
      await withComponent({
        replacesId: UUID,
        materials: [{ name: 'آلومینیوم', replacesId: OTHER_UUID }],
      }),
    ).toHaveLength(0);
  });

  it.each([
    ['a replacesId that is no uuid', { replacesId: 'core' }],
    ['a replacesId with an id', { id: UUID, replacesId: OTHER_UUID }],
  ])('refuses a component entry with %s', async (_label, entry) => {
    expect(
      await withComponent({ ...entry, materials: [{ name: 'مس' }] }),
    ).not.toHaveLength(0);
  });

  it.each([
    ['a replacesId that is no uuid', { replacesId: 'copper' }],
    ['a replacesId with an id', { id: UUID, replacesId: OTHER_UUID }],
    [
      'standard weights on a kept material',
      { id: UUID, standardWeights: [{ standardBomId: UUID, weight: 20 }] },
    ],
    [
      'standard weights on a replacing material',
      {
        replacesId: UUID,
        standardWeights: [{ standardBomId: UUID, weight: 20 }],
      },
    ],
    [
      'a standard weight of zero',
      { standardWeights: [{ standardBomId: UUID, weight: 0 }] },
    ],
    [
      'a negative standard weight',
      { standardWeights: [{ standardBomId: UUID, weight: -1 }] },
    ],
    [
      'a standard weight without its standard BOM',
      { standardWeights: [{ weight: 20 }] },
    ],
    [
      'a standard weight for a standard BOM id that is no uuid',
      { standardWeights: [{ standardBomId: 'MI-100', weight: 20 }] },
    ],
    [
      'two standard weights for one standard BOM',
      {
        standardWeights: [
          { standardBomId: UUID, weight: 20 },
          { standardBomId: UUID, weight: 25 },
        ],
      },
    ],
  ])('refuses a material entry with %s', async (_label, entry) => {
    expect(await withMaterial(entry)).not.toHaveLength(0);
  });
});

// The product tree: a product's own code and its folder.
async function fieldsWithErrors(body: Record<string, unknown>) {
  const errors = await errorsFor(body);
  return errors.map((error) => error.property);
}

describe('UpdateProductDto — its place in the product tree', () => {
  it('requires a code, refusing a blank one and one holding "/"', async () => {
    expect(await fieldsWithErrors({})).toEqual(['code']);
    expect(await fieldsWithErrors({ code: ' '.repeat(3) })).toEqual(['code']);
    expect(await fieldsWithErrors({ code: '02/1' })).toEqual(['code']);
  });

  it('trims the code', () => {
    expect(plainToInstance(UpdateProductDto, { code: ' 007 ' }).code).toBe(
      '007',
    );
  });

  it('accepts no folder, the root as null, and a folder id; refuses anything else', async () => {
    expect(await fieldsWithErrors({ code: '7' })).toEqual([]);
    expect(await fieldsWithErrors({ code: '7', folderId: null })).toEqual([]);
    expect(await fieldsWithErrors({ code: '7', folderId: UUID })).toEqual([]);
    expect(await fieldsWithErrors({ code: '7', folderId: 'root' })).toEqual([
      'folderId',
    ]);
  });
});

// Issue #141: how its full name is made, and a name that may be empty.
describe('UpdateProductDto — its naming', () => {
  it("accepts no naming, 'path' and 'manual'; refuses anything else", async () => {
    expect(await fieldsWithErrors({ code: '7' })).toEqual([]);
    expect(await fieldsWithErrors({ code: '7', naming: 'path' })).toEqual([]);
    expect(await fieldsWithErrors({ code: '7', naming: 'manual' })).toEqual([]);
    expect(await fieldsWithErrors({ code: '7', naming: 'folder' })).toEqual([
      'naming',
    ]);
  });

  it('accepts an empty name — a product named by its folders alone', async () => {
    expect(await fieldsWithErrors({ code: '7', name: '' })).toEqual([]);
  });

  it('refuses a name that is no text', async () => {
    expect(await fieldsWithErrors({ code: '7', name: 7 })).toEqual(['name']);
  });
});
