import { EntityNotFound, Identity } from '@framework/domain';
import {
  EditMiComponentInput,
  EditMiMaterialInput,
  RegisterMiComponentInput,
} from '@manufacturing-instructions/application/commands/manufacturing-instruction-component.input';
import {
  ManufacturingInstructionComponentNotFound,
  ManufacturingInstructionCompositionEntryNotFound,
  ManufacturingInstructionMaterialNotFound,
  ManufacturingInstructionProductNotFound,
} from '@manufacturing-instructions/application/exceptions';
import { MiComponentLine } from '@manufacturing-instructions/domain/value/mi-component-line.vo';
import { MiMaterialLine } from '@manufacturing-instructions/domain/value/mi-material-line.vo';
import { MiProduct } from '@manufacturing-instructions/domain/value/mi-product.vo';
import {
  RevisedComponentLine,
  RevisedMaterialLine,
} from '@manufacturing-instructions/domain/value/revised-component-line.vo';
import { Injectable } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { CompositionCatalog } from '@products/application/queries/get-composition-catalog/composition-catalog.read-model';
import { GetCompositionCatalogQuery } from '@products/application/queries/get-composition-catalog/get-composition-catalog.query';
import { GetProductQuery } from '@products/application/queries/get-product/get-product.query';
import { ProductReadModel } from '@products/application/queries/list-products/product.read-model';

/**
 * Builds an MI's product snapshot and composition from `products`' catalog
 * (ADR 0011) — the module's one read-side crossing into `products`, through
 * the `QueryBus` only (`GetProductQuery` for the product, read for a
 * snapshot so its row is held against an edit until the caller's unit of
 * work ends; `GetCompositionCatalogQuery` for the components' and
 * materials' names). Nothing here registers a catalog entry: an id that is
 * not registered is the request's own 400.
 */
@Injectable()
export class MiCompositionFactory {
  constructor(private readonly queryBus: QueryBus) {}

  async productOf(productId: Identity): Promise<MiProduct> {
    try {
      const product = await this.queryBus.execute<
        GetProductQuery,
        ProductReadModel
      >(new GetProductQuery(productId, true));
      return MiProduct.of(productId, product.fullName, product.fullCode);
    } catch (error) {
      if (error instanceof EntityNotFound) {
        throw ManufacturingInstructionProductNotFound.withId(
          productId.asString(),
        );
      }
      throw error;
    }
  }

  /** The composition of an MI registered, in the order sent. */
  async componentLines(
    components: readonly RegisterMiComponentInput[],
  ): Promise<MiComponentLine[]> {
    const catalog = await this.catalogOf(
      components.map((component) => component.componentId),
      components.flatMap((component) => component.materialIds),
    );
    return components.map((component) =>
      MiComponentLine.of(
        Identity.fromString(component.componentId),
        catalog.componentName(component.componentId),
        component.materialIds.map((materialId) =>
          MiMaterialLine.of(
            Identity.fromString(materialId),
            catalog.materialName(materialId),
          ),
        ),
      ),
    );
  }

  /**
   * The composition of an edited MI, each line told apart by its origin
   * against `current` — kept, replacing a current line, or added — so that
   * the MI can tell a correction from a removal (issue #136).
   */
  async reviseComponentLines(
    current: readonly MiComponentLine[],
    components: readonly EditMiComponentInput[],
  ): Promise<RevisedComponentLine[]> {
    const catalog = await this.catalogOf(
      components.map((component) => component.componentId),
      components.flatMap((component) =>
        component.materials.map((material) => material.materialId),
      ),
    );
    return components.map((component) =>
      MiCompositionFactory.revisedComponent(current, component, catalog),
    );
  }

  private static revisedComponent(
    current: readonly MiComponentLine[],
    component: EditMiComponentInput,
    catalog: NamedCatalog,
  ): RevisedComponentLine {
    const replaced =
      component.replacesComponentId === undefined
        ? undefined
        : current.find(
            (line) =>
              line.componentId().asString() === component.replacesComponentId,
          );
    if (component.replacesComponentId !== undefined && replaced === undefined) {
      throw ManufacturingInstructionCompositionEntryNotFound.forComponent(
        component.replacesComponentId,
      );
    }
    const kept =
      replaced === undefined
        ? current.find(
            (line) => line.componentId().asString() === component.componentId,
          )
        : undefined;
    const componentId = Identity.fromString(component.componentId);
    const name = kept?.name() ?? catalog.componentName(component.componentId);
    const materials = component.materials.map((material) =>
      MiCompositionFactory.revisedMaterial(
        (kept ?? replaced)?.materials() ?? [],
        material,
        catalog,
      ),
    );
    if (kept !== undefined) {
      return RevisedComponentLine.kept(componentId, name, materials);
    }
    if (replaced !== undefined) {
      return RevisedComponentLine.replacing(
        replaced.componentId(),
        componentId,
        name,
        materials,
      );
    }
    return RevisedComponentLine.added(componentId, name, materials);
  }

  private static revisedMaterial(
    current: readonly MiMaterialLine[],
    material: EditMiMaterialInput,
    catalog: NamedCatalog,
  ): RevisedMaterialLine {
    if (material.replacesMaterialId !== undefined) {
      const replaced = current.find(
        (line) => line.materialId().asString() === material.replacesMaterialId,
      );
      if (replaced === undefined) {
        throw ManufacturingInstructionCompositionEntryNotFound.forMaterial(
          material.replacesMaterialId,
        );
      }
      return RevisedMaterialLine.replacing(
        replaced.materialId(),
        MiMaterialLine.of(
          Identity.fromString(material.materialId),
          catalog.materialName(material.materialId),
        ),
      );
    }
    const kept = current.find(
      (line) => line.materialId().asString() === material.materialId,
    );
    if (kept !== undefined) {
      return RevisedMaterialLine.kept(kept);
    }
    return RevisedMaterialLine.added(
      MiMaterialLine.of(
        Identity.fromString(material.materialId),
        catalog.materialName(material.materialId),
      ),
    );
  }

  private async catalogOf(
    componentIds: readonly string[],
    materialIds: readonly string[],
  ): Promise<NamedCatalog> {
    const catalog = await this.queryBus.execute<
      GetCompositionCatalogQuery,
      CompositionCatalog
    >(
      new GetCompositionCatalogQuery(
        [...new Set(componentIds)],
        [...new Set(materialIds)],
      ),
    );
    return new NamedCatalog(catalog);
  }
}

/** The catalog's answer, every id asked for named — or the request's 400. */
class NamedCatalog {
  constructor(private readonly catalog: CompositionCatalog) {}

  componentName(id: string): string {
    const entry = this.catalog.components.find((each) => each.id === id);
    if (entry === undefined) {
      throw ManufacturingInstructionComponentNotFound.withId(id);
    }
    return entry.name;
  }

  materialName(id: string): string {
    const entry = this.catalog.materials.find((each) => each.id === id);
    if (entry === undefined) {
      throw ManufacturingInstructionMaterialNotFound.withId(id);
    }
    return entry.name;
  }
}
