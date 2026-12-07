import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';

import { UpdateProductDto } from './update-product.dto';

const UUID = '550e8400-e29b-41d4-a716-446655440001';

function errorsFor(body: Record<string, unknown>): Promise<ValidationError[]> {
  return validate(plainToInstance(UpdateProductDto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
}

// ADR 0011: the recipe is the MI's (`UpdateManufacturingInstructionDto`);
// a product's edit carries no composition.
describe('UpdateProductDto — no composition', () => {
  it('refuses components', async () => {
    const errors = await errorsFor({
      code: '7',
      components: [{ name: 'مغزی', materials: [{ name: 'مس' }] }],
    });
    expect(errors.map((error) => error.property)).toEqual(['components']);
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
