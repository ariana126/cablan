import {
  BomComponentInput,
  BomMaterialInput,
} from '@boms/application/commands/bom-component.input';
import {
  BomCompositionEntryNotFound,
  BomManufacturingInstructionNotFound,
} from '@boms/application/exceptions';
import { BomComponentLine } from '@boms/domain/value/bom-component-line.vo';
import { BomMaterialLine } from '@boms/domain/value/bom-material-line.vo';
import { MiClone } from '@boms/domain/value/mi-clone';
import { Weight } from '@boms/domain/value/weight.vo';
import { EntityNotFound, Identity } from '@framework/domain';
import { GetManufacturingInstructionByMiCodeQuery } from '@manufacturing-instructions/application/queries/get-manufacturing-instruction-by-mi-code/get-manufacturing-instruction-by-mi-code.query';
import {
  ManufacturingInstructionReadModel,
  MiComponentItem,
  MiMaterialItem,
} from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import { Injectable } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';

/**
 * The MI a daily BOM is made by (ADR 0011), as the daily BOM clones it, with
 * the MI's current standard BOM — what the daily BOM is pinned to, `null`
 * while the MI has none — and the daily BOM's own component/material lines
 * cloned from the MI's composition. `RegisterBomHandler` and
 * `ResampleBomHandler` fix all of it onto the daily BOM; `EditBomHandler`
 * uses `componentLines`, and the rest only when the edit re-points the daily
 * BOM at another MI (see `Bom.editRepointed()`).
 */
export interface BomComposition {
  readonly mi: MiClone;
  // The MI's product's id — what an edit re-pointing a daily BOM at another
  // MI code checks against its order (issue #101).
  readonly productId: string;
  readonly currentStandardBomId: Identity | null;
  readonly componentLines: BomComponentLine[];
}

/**
 * What a daily BOM being edited already holds: its MI and its lines. Since
 * issue #147 a line the System Admin removed from the MI stays on the daily
 * BOMs registered before; an edit keeping the daily BOM on that MI may keep
 * it (its weight editable as any other's).
 */
export interface HeldComposition {
  readonly manufacturingInstructionId: Identity;
  readonly components: readonly BomComponentLine[];
}

/** One component line a daily BOM may be given, and its materials, in order. */
interface ClonableComponent {
  readonly componentId: string;
  readonly name: string;
  readonly materials: readonly { materialId: string; name: string }[];
}

/**
 * Clones an MI's composition into a daily BOM's own owned component/material
 * lines, attaching the caller-supplied weight to each material. This is a
 * real copy, not a reference: once built, the returned `BomComponentLine`s
 * are immutable value objects with no link back to the MI, so a later change
 * to the MI's composition never retroactively changes an already-registered
 * daily BOM — the MI's own propagators carry its corrections in.
 *
 * Reads the MI through `GetManufacturingInstructionByMiCodeQuery` on the
 * `QueryBus` — never a direct call into `manufacturing-instructions`'
 * repository or domain layer. See src/modules/boms/CLAUDE.md and the narrow
 * dependency-cruiser exception this relies on. The read model carries the
 * MI's current standard BOM, so one query serves the clone and the pin.
 * It reads the MI held `FOR SHARE` (ADR 0011): a standard BOM registered
 * meanwhile, its MI held `FOR UPDATE`, either commits first and is read as
 * current, or waits for the daily BOM and then late-pins it — so the caller
 * dispatches it inside the unit of work that saves the daily BOM.
 *
 * Used identically by registration, re-sampling and editing: every
 * `componentId`/`materialId` here must already be in the MI's composition,
 * or the whole request is rejected before anything is built — but for an
 * edit, which may also keep the lines the daily BOM already holds while it
 * stays on that MI (`buildEditedComposition()`, issue #147). The cloned
 * lines are laid out in the MI's own order, whatever order the caller listed
 * them in, lines only the daily BOM holds after them in its own order.
 */
@Injectable()
export class BomCompositionFactory {
  constructor(private readonly queryBus: QueryBus) {}

  async buildComposition(
    miCode: string,
    components: BomComponentInput[],
  ): Promise<BomComposition> {
    const mi = await this.fetchMi(miCode);
    return BomCompositionFactory.compositionOf(
      mi,
      BomCompositionFactory.clonableFrom(mi),
      components,
    );
  }

  /**
   * As `buildComposition()`, for an edit of a daily BOM holding `held`: when
   * `miCode` finds the daily BOM's own MI, a line it holds that the MI no
   * longer has is clonable too, under the name it stored. Another MI (a
   * re-pointing) offers only its own lines.
   */
  async buildEditedComposition(
    miCode: string,
    components: BomComponentInput[],
    held: HeldComposition,
  ): Promise<BomComposition> {
    const mi = await this.fetchMi(miCode);
    const ownMi = held.manufacturingInstructionId.asString() === mi.id;
    return BomCompositionFactory.compositionOf(
      mi,
      ownMi
        ? BomCompositionFactory.withHeldLines(
            BomCompositionFactory.clonableFrom(mi),
            held.components,
          )
        : BomCompositionFactory.clonableFrom(mi),
      components,
    );
  }

  private static compositionOf(
    mi: ManufacturingInstructionReadModel,
    clonable: readonly ClonableComponent[],
    components: BomComponentInput[],
  ): BomComposition {
    return {
      mi: MiClone.of({
        manufacturingInstructionId: Identity.fromString(mi.id),
        miCode: mi.miCode,
        productName: mi.productName,
        productCode: mi.productCode,
        standardLength: mi.standardLength,
      }),
      productId: mi.productId,
      currentStandardBomId:
        mi.currentStandardBomId === null
          ? null
          : Identity.fromString(mi.currentStandardBomId),
      componentLines: inMiOrder(
        clonable.map((component) => component.componentId),
        components.map((component) =>
          BomCompositionFactory.buildComponentLine(clonable, component),
        ),
        (line) => line.componentId().asString(),
      ),
    };
  }

  private static clonableFrom(
    mi: ManufacturingInstructionReadModel,
  ): ClonableComponent[] {
    return mi.components.map((component: MiComponentItem) => ({
      componentId: component.componentId,
      name: component.name,
      materials: component.materials.map((material: MiMaterialItem) => ({
        materialId: material.materialId,
        name: material.name,
      })),
    }));
  }

  /** `clonable` and, after each component's own, the held lines it lacks. */
  private static withHeldLines(
    clonable: readonly ClonableComponent[],
    held: readonly BomComponentLine[],
  ): ClonableComponent[] {
    const merged = clonable.map((component) => ({
      ...component,
      materials: [...component.materials],
    }));
    for (const line of held) {
      const componentId = line.componentId().asString();
      let component = merged.find(
        (candidate) => candidate.componentId === componentId,
      );
      if (component === undefined) {
        component = { componentId, name: line.name(), materials: [] };
        merged.push(component);
      }
      for (const material of line.materials()) {
        const materialId = material.materialId().asString();
        if (
          !component.materials.some(
            (candidate) => candidate.materialId === materialId,
          )
        ) {
          component.materials.push({ materialId, name: material.name() });
        }
      }
    }
    return merged;
  }

  private async fetchMi(
    miCode: string,
  ): Promise<ManufacturingInstructionReadModel> {
    try {
      return await this.queryBus.execute<
        GetManufacturingInstructionByMiCodeQuery,
        ManufacturingInstructionReadModel
      >(new GetManufacturingInstructionByMiCodeQuery(miCode, true));
    } catch (error) {
      if (error instanceof EntityNotFound) {
        throw BomManufacturingInstructionNotFound.withMiCode(miCode);
      }
      throw error;
    }
  }

  private static buildComponentLine(
    clonable: readonly ClonableComponent[],
    component: BomComponentInput,
  ): BomComponentLine {
    const existingComponent = clonable.find(
      (candidate) => candidate.componentId === component.componentId,
    );
    if (existingComponent === undefined) {
      throw BomCompositionEntryNotFound.forComponent(component.componentId);
    }

    const materialLines = inMiOrder(
      existingComponent.materials.map((material) => material.materialId),
      component.materials.map((material) =>
        BomCompositionFactory.buildMaterialLine(existingComponent, material),
      ),
      (line) => line.materialId().asString(),
    );

    return BomComponentLine.of(
      Identity.fromString(existingComponent.componentId),
      existingComponent.name,
      materialLines,
    );
  }

  private static buildMaterialLine(
    component: ClonableComponent,
    material: BomMaterialInput,
  ): BomMaterialLine {
    const existingMaterial = component.materials.find(
      (candidate) => candidate.materialId === material.materialId,
    );
    if (existingMaterial === undefined) {
      throw BomCompositionEntryNotFound.forMaterial(material.materialId);
    }

    return BomMaterialLine.of(
      Identity.fromString(existingMaterial.materialId),
      existingMaterial.name,
      material.weight === null ? null : Weight.ofGrams(material.weight),
    );
  }
}

// Sorts already-validated lines into the order their counterparts hold in
// the MI. Every id is known to be present there — a missing one was
// rejected while the line was built.
function inMiOrder<T>(
  ids: readonly string[],
  lines: T[],
  idOf: (line: T) => string,
): T[] {
  const rank = new Map(ids.map((id, index) => [id, index]));
  return lines.toSorted(
    (a, b) => (rank.get(idOf(a)) ?? 0) - (rank.get(idOf(b)) ?? 0),
  );
}
