import { ProductMapper } from './product.mapper';
import { ProductFamilyMapper } from './product-family.mapper';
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
      naming: 'manual',
      familyId: null,
      attributeValues: [],
    };

    expect(ProductMapper.toPersistence(ProductMapper.toDomain(row))).toEqual(
      row,
    );
  });
});

describe('a product of a family', () => {
  const row = {
    id: ID,
    name: '',
    folderId: 'folder',
    code: '01',
    fullName: 'کابل شبکه مس',
    fullCode: '01/01/01',
    naming: 'automatic',
    familyId: 'family',
    attributeValues: [{ attributeId: 'conductor', valueId: 'copper' }],
  };

  it('round-trips with its values, its typed name empty when named automatically', () => {
    expect(ProductMapper.toPersistence(ProductMapper.toDomain(row))).toEqual(
      row,
    );
  });

  it('is refused with a naming nobody knows', () => {
    expect(() => ProductMapper.toDomain({ ...row, naming: 'path' })).toThrow(
      'path',
    );
  });
});

describe('a product family', () => {
  it('round-trips with both orders, its default lists kept under an empty branch', () => {
    const row = {
      id: ID,
      name: 'کابل شبکه',
      attributes: [
        { attributeId: 'conductor', treePosition: 0, namePosition: 1 },
        { attributeId: 'size', treePosition: 1, namePosition: 0 },
      ],
      allowedLists: [
        {
          attributeId: 'conductor',
          branch: [],
          values: [{ valueId: 'copper', showInName: true }],
        },
        {
          attributeId: 'size',
          branch: [],
          values: [{ valueId: '0.50', showInName: false }],
        },
        { attributeId: 'size', branch: ['copper'], values: [] },
      ],
    };

    const family = ProductFamilyMapper.toDomain(row);

    expect(family.definition().nameOrder()).toEqual(['size', 'conductor']);
    expect(ProductFamilyMapper.toPersistence(family)).toEqual(row);
  });
});
