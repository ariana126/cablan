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
      code: '07',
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
  // Issue #148: two digits, 01 to 99, or none to keep the one it has.
  it('accepts no code and a two-digit one, in Persian digits too', async () => {
    expect(await fieldsWithErrors({})).toEqual([]);
    expect(await fieldsWithErrors({ code: '07' })).toEqual([]);
    expect(await fieldsWithErrors({ code: ' ۰۷ ' })).toEqual([]);
  });

  it.each([
    '',
    ' '.repeat(3),
    '5',
    '00',
    '100',
    'ABC',
    'tmp-3',
    '02/1',
    7,
    null,
  ])('refuses %p as a code', async (code) => {
    expect(await fieldsWithErrors({ code })).toEqual(['code']);
  });

  it('trims the code and takes its digits as English ones', () => {
    expect(plainToInstance(UpdateProductDto, { code: ' ۰۷ ' }).code).toBe('07');
  });

  it('accepts no folder, the root as null, and a folder id; refuses anything else', async () => {
    expect(await fieldsWithErrors({ code: '07' })).toEqual([]);
    expect(await fieldsWithErrors({ code: '07', folderId: null })).toEqual([]);
    expect(await fieldsWithErrors({ code: '07', folderId: UUID })).toEqual([]);
    expect(await fieldsWithErrors({ code: '07', folderId: 'root' })).toEqual([
      'folderId',
    ]);
  });
});

// Issue #141: how its full name is made, and a name that may be empty.
describe('UpdateProductDto — its naming', () => {
  it("accepts no naming, 'path' and 'manual'; refuses anything else", async () => {
    expect(await fieldsWithErrors({ code: '07' })).toEqual([]);
    expect(await fieldsWithErrors({ code: '07', naming: 'path' })).toEqual([]);
    expect(await fieldsWithErrors({ code: '07', naming: 'manual' })).toEqual(
      [],
    );
    expect(await fieldsWithErrors({ code: '07', naming: 'folder' })).toEqual([
      'naming',
    ]);
  });

  it('accepts an empty name — a product named by its folders alone', async () => {
    expect(await fieldsWithErrors({ code: '07', name: '' })).toEqual([]);
  });

  it('refuses a name that is no text', async () => {
    expect(await fieldsWithErrors({ code: '07', name: 7 })).toEqual(['name']);
  });
});
