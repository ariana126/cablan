import { describe, expect, it } from 'vitest';

import {
  addedLines,
  removesNothing,
  toRegisterMiDto,
  toUpdateMiDto,
  withStandardWeights,
} from './composition-edit';
import { MiFormModel } from './mi-form-model';

/** The MI as the edit dialog opened it: «مغزی» (مسی، قلع) and «روکش» (PVC), by catalog ids. */
const original: MiFormModel = {
  productId: 'p1',
  miCode: 'MI-100',
  standardLength: 500,
  components: [
    {
      openedId: 'core',
      componentId: 'core',
      materials: [
        { openedId: 'copper', materialId: 'copper' },
        { openedId: 'tin', materialId: 'tin' },
      ],
    },
    {
      openedId: 'sheath',
      componentId: 'sheath',
      materials: [{ openedId: 'pvc', materialId: 'pvc' }],
    },
  ],
};

/** `original` with its first component's materials replaced by `materials`. */
const withCoreMaterials = (
  materials: MiFormModel['components'][number]['materials'],
): MiFormModel => ({
  ...original,
  components: [{ ...original.components[0], materials }, original.components[1]],
});

const names = {
  components: new Map([
    ['core', 'مغزی'],
    ['sheath', 'روکش'],
    ['armour', 'زره'],
  ]),
  materials: new Map([
    ['copper', 'مسی'],
    ['tin', 'قلع'],
    ['pvc', 'PVC'],
    ['steel', 'فولاد'],
  ]),
};

describe('toRegisterMiDto', () => {
  it('sends the product, MI code, standard length and each component with its material ids', () => {
    expect(toRegisterMiDto(original)).toEqual({
      productId: 'p1',
      miCode: 'MI-100',
      standardLength: 500,
      components: [
        { componentId: 'core', materialIds: ['copper', 'tin'] },
        { componentId: 'sheath', materialIds: ['pvc'] },
      ],
    });
  });
});

describe('toUpdateMiDto', () => {
  it('sends nothing but the composition when only it is unchanged', () => {
    expect(toUpdateMiDto(original, original)).toEqual({
      components: [
        { componentId: 'core', materials: [{ materialId: 'copper' }, { materialId: 'tin' }] },
        { componentId: 'sheath', materials: [{ materialId: 'pvc' }] },
      ],
    });
  });

  it('sends the MI code, standard length and product only when they changed', () => {
    const dto = toUpdateMiDto(
      { ...original, miCode: 'MI-101', standardLength: 480, productId: 'p2' },
      original,
    );

    expect(dto).toMatchObject({ miCode: 'MI-101', standardLength: 480, productId: 'p2' });
  });

  it('sends a component whose picker names something else as the replacement of the one it opened with', () => {
    const dto = toUpdateMiDto(
      {
        ...original,
        components: [{ ...original.components[0], componentId: 'armour' }, original.components[1]],
      },
      original,
    );

    expect(dto.components?.[0]).toEqual({
      componentId: 'armour',
      replacesComponentId: 'core',
      materials: [{ materialId: 'copper' }, { materialId: 'tin' }],
    });
  });

  it('sends a material whose picker names something else as the replacement of the one it opened with', () => {
    const dto = toUpdateMiDto(
      withCoreMaterials([
        { openedId: 'copper', materialId: 'steel' },
        { openedId: 'tin', materialId: 'tin' },
      ]),
      original,
    );

    expect(dto.components?.[0].materials).toEqual([
      { materialId: 'steel', replacesMaterialId: 'copper' },
      { materialId: 'tin' },
    ]);
  });

  it('sends an added row with neither', () => {
    const dto = toUpdateMiDto(
      withCoreMaterials([...original.components[0].materials, { materialId: 'steel' }]),
      original,
    );

    expect(dto.components?.[0].materials.at(-1)).toEqual({ materialId: 'steel' });
  });

  it('keeps the order on screen', () => {
    const dto = toUpdateMiDto(
      { ...original, components: [original.components[1], original.components[0]] },
      original,
    );

    expect(dto.components?.map((component) => component.componentId)).toEqual(['sheath', 'core']);
  });
});

describe('removesNothing', () => {
  it('holds while every line it opened with is still on a row, kept or replaced', () => {
    expect(removesNothing(original, original)).toBe(true);
    expect(
      removesNothing(
        withCoreMaterials([
          { openedId: 'copper', materialId: 'steel' },
          { openedId: 'tin', materialId: 'tin' },
          { materialId: 'pvc' },
        ]),
        original,
      ),
    ).toBe(true);
  });

  it('fails once a material row it opened with is gone', () => {
    expect(removesNothing(withCoreMaterials([original.components[0].materials[0]]), original)).toBe(
      false,
    );
  });

  it('fails once a component row it opened with is gone, even added back by name', () => {
    const readded: MiFormModel = {
      ...original,
      components: [
        { componentId: 'core', materials: original.components[0].materials },
        original.components[1],
      ],
    };

    expect(removesNothing(readded, original)).toBe(false);
  });
});

describe('addedLines', () => {
  it('lists every added material, in a kept component or an added one, named for the dialog', () => {
    const dto = toUpdateMiDto(
      {
        ...original,
        components: [
          {
            ...original.components[0],
            materials: [...original.components[0].materials, { materialId: 'pvc' }],
          },
          original.components[1],
          { componentId: 'armour', materials: [{ materialId: 'steel' }] },
        ],
      },
      original,
    );

    expect(addedLines(dto, original, names)).toEqual([
      { componentId: 'core', componentName: 'مغزی', materialId: 'pvc', materialName: 'PVC' },
      { componentId: 'armour', componentName: 'زره', materialId: 'steel', materialName: 'فولاد' },
    ]);
  });

  it('counts no replacement as an addition', () => {
    const dto = toUpdateMiDto(
      withCoreMaterials([
        { openedId: 'copper', materialId: 'steel' },
        { openedId: 'tin', materialId: 'tin' },
      ]),
      original,
    );

    expect(addedLines(dto, original, names)).toEqual([]);
  });
});

describe('withStandardWeights', () => {
  it('carries the weights on the body, and leaves it as it was with none', () => {
    const dto = toUpdateMiDto(original, original);
    const weights = [
      { standardBomId: 'sb-1', componentId: 'core', materialId: 'steel', weight: 20 },
    ];

    expect(withStandardWeights(dto, weights)).toEqual({ ...dto, standardWeights: weights });
    expect(withStandardWeights(dto, [])).toEqual(dto);
  });
});
