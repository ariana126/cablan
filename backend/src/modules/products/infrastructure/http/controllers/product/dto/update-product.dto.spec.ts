import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';

import { UpdateProductDto } from './update-product.dto';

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

  // Issue #149: it follows from the product's family and values.
  it('refuses a folder', async () => {
    expect(await fieldsWithErrors({ folderId: null })).toEqual(['folderId']);
  });
});

describe('UpdateProductDto — its naming', () => {
  it("accepts no naming, 'automatic' and 'manual'; refuses anything else", async () => {
    expect(await fieldsWithErrors({ naming: 'automatic' })).toEqual([]);
    expect(await fieldsWithErrors({ naming: 'manual' })).toEqual([]);
    for (const naming of ['path', null]) {
      expect(await fieldsWithErrors({ naming })).toEqual(['naming']);
    }
  });

  it('refuses a name that is no text', async () => {
    for (const name of [7, null]) {
      expect(await fieldsWithErrors({ name })).toEqual(['name']);
    }
  });
});
