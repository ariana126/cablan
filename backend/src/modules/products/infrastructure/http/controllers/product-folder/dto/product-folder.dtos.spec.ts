import { ClassConstructor, plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateProductFolderDto } from './create-product-folder.dto';
import { UpdateProductFolderDto } from './update-product-folder.dto';

async function fieldsWithErrors(
  dto: ClassConstructor<object>,
  body: Record<string, unknown>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

const edit = (body: object) =>
  fieldsWithErrors(UpdateProductFolderDto, { name: 'شبکه', ...body });

// Issue #148: the system gives a folder its code; an edit may set another.
describe('the code of a folder on the wire', () => {
  it('is refused when registering one', async () => {
    const folder = { parentId: null, name: 'شبکه' };

    expect(await fieldsWithErrors(CreateProductFolderDto, folder)).toEqual([]);
    expect(
      await fieldsWithErrors(CreateProductFolderDto, { ...folder, code: '07' }),
    ).toEqual(['code']);
  });

  it('is optional when editing one, two digits when given', async () => {
    expect(await edit({})).toEqual([]);
    expect(await edit({ code: '۰۷' })).toEqual([]);
    for (const code of ['', '5', '00', '100', 'tmp-3', null]) {
      expect(await edit({ code })).toEqual(['code']);
    }
  });
});
