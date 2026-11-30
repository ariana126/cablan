import { describe, expect, it } from 'vitest';

import {
  addedMaterials,
  removesNothing,
  toUpdateProductDto,
  withStandardWeights,
} from './composition-edit';
import { ProductFormModel } from './server-errors';

/** The product as the edit dialog opened it: «مغزی» (مسی، قلع) and «روکش» (PVC). */
const original: ProductFormModel = {
  name: 'کابل NYY',
  naming: 'path',
  code: '7',
  folderId: 'f1',
  components: [
    {
      id: 'core',
      name: 'مغزی',
      materials: [
        { id: 'copper', name: 'مسی' },
        { id: 'tin', name: 'قلع' },
      ],
    },
    { id: 'sheath', name: 'روکش', materials: [{ id: 'pvc', name: 'PVC' }] },
  ],
};

/** `original` with its first component's materials replaced by `materials`. */
const withCoreMaterials = (
  materials: ProductFormModel['components'][number]['materials'],
): ProductFormModel => ({
  ...original,
  components: [{ ...original.components[0], materials }, original.components[1]],
});

describe('toUpdateProductDto', () => {
  it('sends every row it opened with by its own id', () => {
    expect(toUpdateProductDto(original, original)).toEqual({
      name: 'کابل NYY',
      naming: 'path',
      code: '7',
      components: [
        {
          id: 'core',
          name: 'مغزی',
          materials: [
            { id: 'copper', name: 'مسی' },
            { id: 'tin', name: 'قلع' },
          ],
        },
        { id: 'sheath', name: 'روکش', materials: [{ id: 'pvc', name: 'PVC' }] },
      ],
    });
  });

  // Issue #141: a naming change is a change of the name, sent with the name it makes.
  it('sends the naming the product is saved under, with its name', () => {
    const dto = toUpdateProductDto({ ...original, naming: 'manual', name: 'کابل ویژه' }, original);

    expect(dto.naming).toBe('manual');
    expect(dto.name).toBe('کابل ویژه');
  });

  it('sends the folder only when it changed — a move, to the root as null', () => {
    expect(toUpdateProductDto({ ...original, folderId: 'f2' }, original).folderId).toBe('f2');
    expect(toUpdateProductDto({ ...original, folderId: 'root' }, original).folderId).toBeNull();
    expect(toUpdateProductDto({ ...original, folderId: '' }, original).folderId).toBeNull();
    expect('folderId' in toUpdateProductDto(original, original)).toBe(false);
  });

  it('sends the code as typed', () => {
    expect(toUpdateProductDto({ ...original, code: '8' }, original).code).toBe('8');
  });

  it('sends a new row without an id', () => {
    const edited = withCoreMaterials([...original.components[0].materials, { name: 'نقره' }]);

    expect(toUpdateProductDto(edited, original).components?.[0].materials).toEqual([
      { id: 'copper', name: 'مسی' },
      { id: 'tin', name: 'قلع' },
      { name: 'نقره' },
    ]);
  });

  it('sends a material row whose picker changed as the replacement of the one it opened with', () => {
    const edited = withCoreMaterials([
      { id: 'copper', name: 'آلومینیوم' },
      { id: 'tin', name: 'قلع' },
    ]);

    expect(toUpdateProductDto(edited, original).components?.[0].materials).toEqual([
      { replacesId: 'copper', name: 'آلومینیوم' },
      { id: 'tin', name: 'قلع' },
    ]);
  });

  it('sends a component row whose picker changed as a replacement, its materials keeping their ids', () => {
    const edited: ProductFormModel = {
      ...original,
      components: [{ ...original.components[0], name: 'هادی' }, original.components[1]],
    };

    expect(toUpdateProductDto(edited, original).components?.[0]).toEqual({
      replacesId: 'core',
      name: 'هادی',
      materials: [
        { id: 'copper', name: 'مسی' },
        { id: 'tin', name: 'قلع' },
      ],
    });
  });

  it('keeps a row whose picker was changed back to what it opened with', () => {
    const edited = withCoreMaterials([
      { id: 'copper', name: 'مسی' },
      { id: 'tin', name: 'قلع' },
    ]);

    expect(toUpdateProductDto(edited, original)).toEqual(toUpdateProductDto(original, original));
  });
});

describe('removesNothing', () => {
  it('holds for the composition it opened with, reordered or renamed', () => {
    const reordered: ProductFormModel = {
      ...original,
      name: 'کابل NYY-J',
      components: [original.components[1], original.components[0]],
    };

    expect(removesNothing(original, original)).toBe(true);
    expect(removesNothing(reordered, original)).toBe(true);
  });

  it('holds for additions and replacements', () => {
    const edited: ProductFormModel = {
      ...original,
      components: [
        {
          ...original.components[0],
          name: 'هادی',
          materials: [
            { id: 'copper', name: 'آلومینیوم' },
            { id: 'tin', name: 'قلع' },
            { name: 'نقره' },
          ],
        },
        original.components[1],
        { name: 'زره', materials: [{ name: 'فولاد' }] },
      ],
    };

    expect(removesNothing(edited, original)).toBe(true);
  });

  it('fails when a component it opened with is gone', () => {
    expect(removesNothing({ ...original, components: [original.components[0]] }, original)).toBe(
      false,
    );
  });

  it('fails when a material it opened with is gone, even if added again by name', () => {
    expect(removesNothing(withCoreMaterials([{ id: 'copper', name: 'مسی' }]), original)).toBe(
      false,
    );
    expect(
      removesNothing(withCoreMaterials([{ id: 'copper', name: 'مسی' }, { name: 'قلع' }]), original),
    ).toBe(false);
  });
});

describe('addedMaterials', () => {
  it('lists every material that is neither kept nor a replacement, added components’ included', () => {
    const edited: ProductFormModel = {
      ...original,
      components: [
        {
          ...original.components[0],
          materials: [
            { id: 'copper', name: 'آلومینیوم' },
            { id: 'tin', name: 'قلع' },
            { name: 'نقره' },
          ],
        },
        original.components[1],
        { name: 'زره', materials: [{ name: 'فولاد' }, { name: 'روی' }] },
      ],
    };

    expect(addedMaterials(toUpdateProductDto(edited, original))).toEqual([
      { componentName: 'مغزی', materialName: 'نقره' },
      { componentName: 'زره', materialName: 'فولاد' },
      { componentName: 'زره', materialName: 'روی' },
    ]);
  });

  it('is empty for an edit that adds nothing', () => {
    expect(addedMaterials(toUpdateProductDto(original, original))).toEqual([]);
  });
});

describe('withStandardWeights', () => {
  it('gives each added material its weights, in the order addedMaterials listed them', () => {
    const edited: ProductFormModel = {
      ...original,
      components: [
        withCoreMaterials([...original.components[0].materials, { name: 'نقره' }]).components[0],
        original.components[1],
        { name: 'زره', materials: [{ name: 'فولاد' }] },
      ],
    };
    const silver = [{ standardBomId: 'mi-100', weight: 20 }];
    const steel = [{ standardBomId: 'mi-100', weight: 35 }];

    const dto = withStandardWeights(toUpdateProductDto(edited, original), [silver, steel]);

    expect(dto.components?.[0].materials).toEqual([
      { id: 'copper', name: 'مسی' },
      { id: 'tin', name: 'قلع' },
      { name: 'نقره', standardWeights: silver },
    ]);
    expect(dto.components?.[1].materials).toEqual([{ id: 'pvc', name: 'PVC' }]);
    expect(dto.components?.[2].materials).toEqual([{ name: 'فولاد', standardWeights: steel }]);
  });

  it('adds nothing for a material given no weights (a product with no standard BOM)', () => {
    const edited = withCoreMaterials([...original.components[0].materials, { name: 'نقره' }]);

    const dto = withStandardWeights(toUpdateProductDto(edited, original), [[]]);

    expect(dto.components?.[0].materials.at(-1)).toEqual({ name: 'نقره' });
  });
});
