import {
  EditMiComponentDto,
  EditMiMaterialDto,
  RegisterManufacturingInstructionDto,
  StandardWeightDto,
  UpdateManufacturingInstructionDto,
} from '../../api/model';
import { MiFormModel } from './mi-form-model';

/**
 * How the MI form's composition reads as a request. Rows carry catalog ids, and on an edit every row
 * keeps the id it opened with (`openedId`), so a row is one of:
 *
 * - **kept** — its picker still names what it opened with: `{ componentId }` / `{ materialId }`;
 * - **a replacement** (issue #136, the System Admin's correction) — its picker now names something
 *   else: the new id plus `replacesComponentId` / `replacesMaterialId` = the one it opened with;
 * - **added** — a row with no opened id: the id alone.
 *
 * A line the form opened with and no row carries any more is a **removal**, which the API refuses for
 * everyone once the MI is in use — removed and added back is still a removal.
 */

/** The POST body. Rebuilt rather than sent as `model()`: signal forms tag array items with
 * bookkeeping a strict server would read as extra properties. */
export function toRegisterMiDto(model: MiFormModel): RegisterManufacturingInstructionDto {
  return {
    productId: model.productId,
    miCode: model.miCode,
    standardLength: model.standardLength,
    components: model.components.map((component) => ({
      componentId: component.componentId,
      materialIds: component.materials.map((material) => material.materialId),
    })),
  };
}

/** The PATCH body: the MI code, standard length and product only when they changed, and the whole
 * composition in its order on screen. */
export function toUpdateMiDto(
  model: MiFormModel,
  original: MiFormModel,
): UpdateManufacturingInstructionDto {
  return {
    ...(model.miCode !== original.miCode ? { miCode: model.miCode } : {}),
    ...(model.standardLength !== original.standardLength
      ? { standardLength: model.standardLength }
      : {}),
    ...(model.productId !== original.productId ? { productId: model.productId } : {}),
    components: model.components.map((component): EditMiComponentDto => ({
      componentId: component.componentId,
      ...(component.openedId !== undefined && component.openedId !== component.componentId
        ? { replacesComponentId: component.openedId }
        : {}),
      materials: component.materials.map((material): EditMiMaterialDto => ({
        materialId: material.materialId,
        ...(material.openedId !== undefined && material.openedId !== material.materialId
          ? { replacesMaterialId: material.openedId }
          : {}),
      })),
    })),
  };
}

/**
 * Whether every component the form opened with, and every material of each, is still on a row —
 * kept or replaced, in any order. Only such an edit is the System Admin's to correct on an MI in
 * use; a removal stays refused, so he is not asked to confirm one.
 */
export function removesNothing(model: MiFormModel, original: MiFormModel): boolean {
  return original.components.every((openedComponent) => {
    const row = model.components.find(
      (component) => component.openedId === openedComponent.openedId,
    );
    return (
      row !== undefined &&
      openedComponent.materials.every((openedMaterial) =>
        row.materials.some((material) => material.openedId === openedMaterial.openedId),
      )
    );
  });
}

/** One line an edit adds, as the standard weights dialog names it and the body sends it. */
export interface AddedLine {
  readonly componentId: string;
  readonly componentName: string;
  readonly materialId: string;
  readonly materialName: string;
}

/** The catalog names the dialog words a line with. */
export interface CatalogNames {
  readonly components: ReadonlyMap<string, string>;
  readonly materials: ReadonlyMap<string, string>;
}

const isAdded = (material: EditMiMaterialDto, opened: ReadonlySet<string>): boolean =>
  material.replacesMaterialId === undefined && !opened.has(material.materialId);

/**
 * Every material the edit adds — to a component it keeps or replaces, or in a component it adds — in
 * the order the body lists them: one neither on the component the form opened with nor replacing
 * one of its materials.
 */
export function addedLines(
  dto: UpdateManufacturingInstructionDto,
  original: MiFormModel,
  names: CatalogNames,
): AddedLine[] {
  return (dto.components ?? []).flatMap((component) => {
    const openedComponent = original.components.find(
      (candidate) =>
        candidate.openedId === (component.replacesComponentId ?? component.componentId),
    );
    const opened = new Set(
      (openedComponent?.materials ?? []).flatMap((material) =>
        material.openedId === undefined ? [] : [material.openedId],
      ),
    );
    return component.materials
      .filter((material) => isAdded(material, opened))
      .map((material) => ({
        componentId: component.componentId,
        componentName: names.components.get(component.componentId) ?? '',
        materialId: material.materialId,
        materialName: names.materials.get(material.materialId) ?? '',
      }));
  });
}

/** The body carrying the standard weights of the lines it adds (none: the body as it was). */
export function withStandardWeights(
  dto: UpdateManufacturingInstructionDto,
  weights: readonly StandardWeightDto[],
): UpdateManufacturingInstructionDto {
  return weights.length === 0 ? dto : { ...dto, standardWeights: [...weights] };
}
