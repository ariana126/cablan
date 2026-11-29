import {
  BomComponentInput,
  BomMaterialInput,
} from '@boms/application/commands/bom-component.input';
import {
  BomCompositionEntryNotFound,
  BomStandardBomNotFound,
} from '@boms/application/exceptions';
import { BomComponentLine } from '@boms/domain/value/bom-component-line.vo';
import { BomMaterialLine } from '@boms/domain/value/bom-material-line.vo';
import { Weight } from '@boms/domain/value/weight.vo';
import { EntityNotFound, Identity } from '@framework/domain';
import { GetManufacturingInstructionByMiCodeQuery } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction-by-mi-code/get-manufacturing-instruction-by-mi-code.query';
import { ManufacturingInstructionReadModel } from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import { Injectable } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';

type StandardBomComponent =
  ManufacturingInstructionReadModel['components'][number];
type StandardBomMaterial = StandardBomComponent['materials'][number];

/**
 * A standard BOM's resolved id and its `brand`/`productName`/`standardLength`
 * snapshot, alongside the daily BOM's own owned component/material lines
 * cloned from that standard BOM's current composition. `standardBomId`,
 * `brand`, `productName` and `standardLength` are what `RegisterBomHandler`
 * fixes onto the new `Bom` (alongside the command's own `standardBomMiCode`)
 * — cloned at registration, the same way `standardBomId` itself is.
 * `EditBomHandler` uses `componentLines`, and the rest only when the edit
 * re-points the daily BOM at another MI code (see `Bom.edit()`).
 */
export interface BomComposition {
  readonly standardBomId: Identity;
  // The standard BOM's own MI code (as stored, English digits) and its
  // product's id — what an edit re-pointing a daily BOM at another MI code
  // keeps and checks against its order (issue #101).
  readonly miCode: string;
  readonly productId: string;
  readonly brand: string;
  readonly productName: string;
  readonly productCode: string | null;
  readonly standardLength: number;
  readonly componentLines: BomComponentLine[];
}

/**
 * Clones a standard BOM's *current* composition into a daily BOM's own owned
 * component/material lines, attaching the caller-supplied weight to each
 * material. This is a real copy, not a reference: once built, the returned
 * `BomComponentLine`s are immutable value objects with no link back to the
 * standard BOM, so a later change to the standard BOM's own composition
 * never retroactively changes an already-registered daily BOM.
 *
 * Reads the standard BOM through `GetManufacturingInstructionByMiCodeQuery` on the
 * `QueryBus` — never a direct call into `manufacturing-instructions`' repository or
 * domain layer — the read-side mirror of `ManufacturingInstructionCompositionFactory`'s
 * own read-side crossing into `products`. See src/modules/boms/CLAUDE.md and
 * the narrow dependency-cruiser exception this relies on.
 *
 * Used identically by both registration and editing: neither operation
 * creates a new `Component`/`Material` master row, so there is no
 * "create vs. reuse" branch — every `componentId`/`materialId` here must
 * already exist in the standard BOM's current composition, or the whole
 * request is rejected before anything is built.
 *
 * The cloned lines are laid out in the standard BOM's own order — its
 * components in the order it defines them, each component's materials
 * likewise — whatever order the caller listed them in, so a daily BOM's
 * composition always reads in the same order as the standard it was cloned
 * from.
 */
@Injectable()
export class BomCompositionFactory {
  constructor(private readonly queryBus: QueryBus) {}

  async buildComposition(
    standardBomMiCode: string,
    components: BomComponentInput[],
  ): Promise<BomComposition> {
    const standardBom = await this.fetchStandardBom(standardBomMiCode);
    return {
      standardBomId: Identity.fromString(standardBom.id),
      miCode: standardBom.miCode,
      productId: standardBom.productId,
      brand: standardBom.brand,
      productName: standardBom.productName,
      productCode: standardBom.productCode,
      standardLength: standardBom.standardLength,
      componentLines: inStandardOrder(
        standardBom.components,
        components.map((component) =>
          BomCompositionFactory.buildComponentLine(standardBom, component),
        ),
        (line) => line.componentId().asString(),
      ),
    };
  }

  private async fetchStandardBom(
    standardBomMiCode: string,
  ): Promise<ManufacturingInstructionReadModel> {
    try {
      return await this.queryBus.execute<
        GetManufacturingInstructionByMiCodeQuery,
        ManufacturingInstructionReadModel
      >(new GetManufacturingInstructionByMiCodeQuery(standardBomMiCode));
    } catch (error) {
      if (error instanceof EntityNotFound) {
        throw BomStandardBomNotFound.withMiCode(standardBomMiCode);
      }
      throw error;
    }
  }

  private static buildComponentLine(
    standardBom: ManufacturingInstructionReadModel,
    component: BomComponentInput,
  ): BomComponentLine {
    const existingComponent = standardBom.components.find(
      (candidate) => candidate.id === component.componentId,
    );
    if (existingComponent === undefined) {
      throw BomCompositionEntryNotFound.forComponent(component.componentId);
    }

    const materialLines = inStandardOrder(
      existingComponent.materials,
      component.materials.map((material) =>
        BomCompositionFactory.buildMaterialLine(existingComponent, material),
      ),
      (line) => line.materialId().asString(),
    );

    return BomComponentLine.of(
      Identity.fromString(existingComponent.id),
      existingComponent.name,
      materialLines,
    );
  }

  private static buildMaterialLine(
    component: StandardBomComponent,
    material: BomMaterialInput,
  ): BomMaterialLine {
    const existingMaterial: StandardBomMaterial | undefined =
      component.materials.find(
        (candidate) => candidate.id === material.materialId,
      );
    if (existingMaterial === undefined) {
      throw BomCompositionEntryNotFound.forMaterial(material.materialId);
    }

    return BomMaterialLine.of(
      Identity.fromString(existingMaterial.id),
      existingMaterial.name,
      material.weight === null ? null : Weight.ofGrams(material.weight),
    );
  }
}

// Sorts already-validated lines into the order their counterparts hold in
// the standard BOM. Every id is known to be present there — a missing one
// was rejected while the line was built.
function inStandardOrder<T>(
  standard: ReadonlyArray<{ id: string }>,
  lines: T[],
  idOf: (line: T) => string,
): T[] {
  const rank = new Map(standard.map((entry, index) => [entry.id, index]));
  return lines.toSorted(
    (a, b) => (rank.get(idOf(a)) ?? 0) - (rank.get(idOf(b)) ?? 0),
  );
}
