import { ProductMapper } from './product.mapper';
import { ProductFolderMapper } from './product-folder.mapper';

const ID = '550e8400-e29b-41d4-a716-446655440000';

// Issue #148: a stored code may be older than the two-digit rule, and must
// still be read — and written back as it was.
describe('reading a product tree node with a tmp code', () => {
  it('round-trips a folder', () => {
    const row = { id: ID, parentId: null, name: 'قدیمی', code: 'tmp-12' };

    expect(
      ProductFolderMapper.toPersistence(ProductFolderMapper.toDomain(row)),
    ).toEqual(row);
  });

  it('round-trips a product', () => {
    const row = {
      id: ID,
      name: 'کابل NYY',
      folderId: null,
      code: 'tmp-12',
      fullName: 'کابل NYY',
      fullCode: 'tmp-12',
      naming: 'path',
    };

    expect(ProductMapper.toPersistence(ProductMapper.toDomain(row))).toEqual(
      row,
    );
  });
});
