import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { UpdateProductFolderDto } from './update-product-folder.dto';

async function fieldsWithErrors(
  body: Record<string, unknown>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(UpdateProductFolderDto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

describe('editing a folder', () => {
  it('takes a two-digit code, and nothing but one', async () => {
    expect(await fieldsWithErrors({ code: '۰۷' })).toEqual([]);
    for (const code of ['', '5', '00', '100', 'tmp-3', null, undefined]) {
      expect(await fieldsWithErrors({ code })).toEqual(['code']);
    }
  });

  // Issue #149: the family or the value names it.
  it('refuses a name', async () => {
    expect(await fieldsWithErrors({ code: '07', name: 'شبکه' })).toEqual([
      'name',
    ]);
  });
});
