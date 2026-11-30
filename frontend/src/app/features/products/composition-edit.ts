import {
  EditProductComponentDto,
  EditProductMaterialDto,
  ProductMaterialStandardWeightDto,
  UpdateProductDto,
} from '../../api/model';
import { folderIdOf } from './folder-options';
import { ProductFormModel } from './server-errors';

/**
 * How an edit of a product's composition reads against the composition the dialog opened with
 * (issue #136). Every row keeps the id it opened with (`ComponentFormModel.id`), so a row is one of:
 *
 * - **kept** — its picker still names what it opened with: sent with its `id`;
 * - **a replacement** — its picker now names something else: sent without `id`, with
 *   `replacesId` = the id it opened with, resolved by the new `name`. A replaced component's
 *   material rows keep their own `id`s (the API reads them as the replaced component's materials);
 * - **added** — a row with no id: sent with neither.
 *
 * A line the dialog opened with and no row carries any more is a **removal**, which the API refuses
 * for everyone once the product is in use — removed and added back by name is still a removal.
 */

/** The PATCH body for an edit: its name, naming (issue #141) and code, its folder only when it changed (a move, `null`
 * for the root), and every row as kept, replacement or addition (above). */
export function toUpdateProductDto(
  model: ProductFormModel,
  original: ProductFormModel,
): UpdateProductDto {
  const folderId = folderIdOf(model.folderId);
  return {
    name: model.name,
    naming: model.naming,
    code: model.code,
    ...(folderId !== folderIdOf(original.folderId) ? { folderId } : {}),
    components: model.components.map((component) => {
      const opened = original.components.find((candidate) => candidate.id === component.id);
      return {
        ...lineIdentity(component, opened),
        name: component.name,
        materials: component.materials.map((material) => ({
          ...lineIdentity(
            material,
            opened?.materials.find((candidate) => candidate.id === material.id),
          ),
          name: material.name,
        })),
      };
    }),
  };
}

/** `{ id }` for a kept row, `{ replacesId }` for a replacement, nothing for an added one. */
function lineIdentity(
  row: { readonly id?: string; readonly name: string },
  opened: { readonly name: string } | undefined,
): { id: string } | { replacesId: string } | Record<string, never> {
  if (row.id === undefined) {
    return {};
  }
  return opened === undefined || opened.name === row.name ? { id: row.id } : { replacesId: row.id };
}

/**
 * Whether every component the dialog opened with, and every material of each, is still on a row —
 * kept or replaced, in any order. Only such an edit is the System Admin's to correct on a product
 * in use; any removal stays refused, so he is not asked to confirm one.
 */
export function removesNothing(model: ProductFormModel, original: ProductFormModel): boolean {
  return original.components.every((openedComponent) => {
    const row = model.components.find((component) => component.id === openedComponent.id);
    return (
      row !== undefined &&
      openedComponent.materials.every((openedMaterial) =>
        row.materials.some((material) => material.id === openedMaterial.id),
      )
    );
  });
}

/** One material an edit adds, as the weights dialog names it. */
export interface AddedMaterial {
  readonly componentName: string;
  readonly materialName: string;
}

const isAdded = (material: EditProductMaterialDto): boolean =>
  material.id === undefined && material.replacesId === undefined;

/** Every material the edit adds — to a component it keeps or replaces, or in a component it adds —
 * in the order the body lists them. */
export function addedMaterials(dto: UpdateProductDto): AddedMaterial[] {
  return (dto.components ?? []).flatMap((component) =>
    component.materials
      .filter(isAdded)
      .map((material) => ({ componentName: component.name, materialName: material.name })),
  );
}

/**
 * The body with each added material carrying its standard weights — `weights[i]` for the `i`-th
 * of `addedMaterials(dto)`. A material given none (a product with no standard BOM) carries no
 * `standardWeights` at all.
 */
export function withStandardWeights(
  dto: UpdateProductDto,
  weights: readonly (readonly ProductMaterialStandardWeightDto[])[],
): UpdateProductDto {
  let next = 0;
  const withWeights = (material: EditProductMaterialDto): EditProductMaterialDto => {
    if (!isAdded(material)) {
      return material;
    }
    const given = weights[next++] ?? [];
    return given.length === 0 ? material : { ...material, standardWeights: [...given] };
  };
  return {
    ...dto,
    components: (dto.components ?? []).map((component): EditProductComponentDto => ({
      ...component,
      materials: component.materials.map(withWeights),
    })),
  };
}
