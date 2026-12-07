import { AggregateRoot, Identity } from '@framework/domain';

import {
  StandardBomComponentSnapshot,
  StandardBomCompositionReplacement,
  StandardBomSnapshot,
} from './events/standard-bom.snapshot';
import { StandardBomDeleted } from './events/standard-bom-deleted.event';
import {
  StandardBomEdited,
  StandardBomFieldChange,
} from './events/standard-bom-edited.event';
import { StandardBomRegistered } from './events/standard-bom-registered.event';
import { StandardBomLineNotInMi } from './exceptions/standard-bom-line-not-in-mi.exception';
import { StandardBomManufacturingInstructionImmutable } from './exceptions/standard-bom-manufacturing-instruction-immutable.exception';
import {
  MissingStandardBomWeight,
  StandardBomWeightMissing,
} from './exceptions/standard-bom-weight-missing.exception';
import { StandardBomWeightRepeated } from './exceptions/standard-bom-weight-repeated.exception';
import { MiRecipe } from './value/mi-recipe';
import { MiReference } from './value/mi-reference.vo';
import { StandardBomComponentLine } from './value/standard-bom-component-line.vo';
import { StandardBomMaterialLine } from './value/standard-bom-material-line.vo';
import { Weight } from './value/weight.vo';

/** The standard weight of one `(component, material)` line of the MI. */
/** One line of a standard BOM — a material of a component — as a set key. */
function standardBomLineKey(
  componentId: Identity,
  materialId: Identity,
): string {
  return `${componentId.asString()}/${materialId.asString()}`;
}

export interface StandardBomWeight {
  readonly componentId: Identity;
  readonly materialId: Identity;
  readonly weight: Weight;
}

export interface StandardBomRegistration {
  readonly recipe: MiRecipe;
  readonly weights: readonly StandardBomWeight[];
  readonly active: boolean;
  readonly description: string | undefined;
}

export interface StoredStandardBom {
  readonly manufacturingInstructionId: Identity;
  readonly active: boolean;
  readonly description: string | undefined;
  readonly components: StandardBomComponentLine[];
}

/** An edit of a standard BOM: each field absent is left as it is. */
export interface StandardBomRevision {
  /** Its own MI sent again is no change; any other is refused. */
  readonly manufacturingInstructionId?: Identity;
  readonly description?: string;
  readonly active?: boolean;
  readonly weights?: readonly StandardBomWeight[];
}

/** One line to weigh: a `(component, material)` pair with the names it goes by. */
interface WeighableLine {
  readonly componentId: Identity;
  readonly componentName: string;
  readonly materialId: Identity;
  readonly materialName: string;
}

/**
 * A standard BOM («آنالیز استاندارد», ADR 0011): one weighing of an MI's
 * recipe — a standard weight for every `(component, material)` line of the
 * MI, exactly those, plus the sales flag «فعال» (`active`, never "current")
 * and a description. Its MI is fixed at registration; its lines mirror the
 * MI's (names and order follow the MI through the propagators). It holds
 * its MI by id alone: what its events say of the MI — code, standard length,
 * product — is the `MiReference` its handler reads and hands in. Which of an
 * MI's standard BOMs is current is not its own state but the newest
 * registration (`StandardBomRegistrationOrder`).
 */
export class StandardBom extends AggregateRoot {
  private constructor(
    id: Identity,
    private readonly _manufacturingInstructionId: Identity,
    private _active: boolean,
    private _description: string | undefined,
    private _components: StandardBomComponentLine[],
  ) {
    super(id);
  }

  public static register(
    registration: StandardBomRegistration,
    mi: MiReference,
    id: Identity = Identity.new(),
  ): StandardBom {
    const { recipe } = registration;
    StandardBom.assertOfTheMi(recipe.manufacturingInstructionId, mi);
    const components = StandardBom.weighed(
      recipe.components.map((component) => ({
        componentId: component.componentId(),
        name: component.name(),
        materials: component.materials().map((material) => ({
          materialId: material.materialId(),
          name: material.name(),
        })),
      })),
      registration.weights,
    );
    const standardBom = new StandardBom(
      id,
      recipe.manufacturingInstructionId,
      registration.active,
      registration.description,
      components,
    );
    standardBom.recordThat(
      new StandardBomRegistered(
        standardBom.id.asString(),
        standardBom.snapshot(mi),
      ),
    );
    return standardBom;
  }

  /** Rehydrates a stored standard BOM; records no event. */
  public static fromPersistence(
    id: Identity,
    stored: StoredStandardBom,
  ): StandardBom {
    return new StandardBom(
      id,
      stored.manufacturingInstructionId,
      stored.active,
      stored.description,
      stored.components,
    );
  }

  /**
   * Its description, active flag and weights, each as sent or left as it
   * is; new weights are held to its lines exactly, as at registration. One
   * `StandardBomEdited` for whatever really changed, none when nothing did,
   * naming its MI as `mi` says.
   */
  public edit(revision: StandardBomRevision, mi: MiReference): void {
    StandardBom.assertOfTheMi(this._manufacturingInstructionId, mi);
    if (
      revision.manufacturingInstructionId !== undefined &&
      !this.isOf(revision.manufacturingInstructionId)
    ) {
      throw StandardBomManufacturingInstructionImmutable.of(
        this.id.asString(),
        revision.manufacturingInstructionId.asString(),
      );
    }
    const description =
      revision.description === undefined
        ? this._description
        : revision.description;
    const active = revision.active ?? this._active;
    const components =
      revision.weights === undefined
        ? this._components
        : StandardBom.weighed(
            this._components.map((component) => ({
              componentId: component.componentId(),
              name: component.name(),
              materials: component.materials().map((material) => ({
                materialId: material.materialId(),
                name: material.name(),
              })),
            })),
            revision.weights,
          );

    const changes: StandardBomFieldChange[] = [];
    StandardBom.noteChange(
      changes,
      'description',
      this._description ?? '',
      description ?? '',
    );
    StandardBom.noteChange(
      changes,
      'active',
      String(this._active),
      String(active),
    );
    const replacedComposition: StandardBomCompositionReplacement | null =
      StandardBom.sameWeights(this._components, components)
        ? null
        : {
            previous: StandardBom.compositionSnapshotOf(this._components),
            current: StandardBom.compositionSnapshotOf(components),
          };

    this._description = description;
    this._active = active;
    this._components = components;
    if (changes.length === 0 && replacedComposition === null) {
      return;
    }
    this.recordThat(
      new StandardBomEdited(
        this.id.asString(),
        mi.miCode().asString(),
        mi.standardLength().asNumber(),
        description,
        active,
        changes,
        replacedComposition,
      ),
    );
  }

  public delete(mi: MiReference): void {
    StandardBom.assertOfTheMi(this._manufacturingInstructionId, mi);
    this.recordThat(
      new StandardBomDeleted(this.id.asString(), this.snapshot(mi)),
    );
  }

  public manufacturingInstructionId(): Identity {
    return this._manufacturingInstructionId;
  }

  public active(): boolean {
    return this._active;
  }

  public description(): string | undefined {
    return this._description;
  }

  public components(): StandardBomComponentLine[] {
    return this._components;
  }

  /**
   * `lines` each given the one weight `weights` holds for it — refused when
   * a weight names no line (`StandardBomLineNotInMi`), weighs one twice
   * (`StandardBomWeightRepeated`) or one is left unweighed
   * (`StandardBomWeightMissing`, every such line in order).
   */
  private static weighed(
    lines: readonly {
      componentId: Identity;
      name: string;
      materials: readonly { materialId: Identity; name: string }[];
    }[],
    weights: readonly StandardBomWeight[],
  ): StandardBomComponentLine[] {
    const weighable: WeighableLine[] = lines.flatMap((component) =>
      component.materials.map((material) => ({
        componentId: component.componentId,
        componentName: component.name,
        materialId: material.materialId,
        materialName: material.name,
      })),
    );
    const weightOf = new Map<string, Weight>();
    for (const given of weights) {
      const key = StandardBom.keyOf(given.componentId, given.materialId);
      if (
        !weighable.some(
          (line) =>
            StandardBom.keyOf(line.componentId, line.materialId) === key,
        )
      ) {
        throw StandardBomLineNotInMi.of(
          given.componentId.asString(),
          given.materialId.asString(),
        );
      }
      if (weightOf.has(key)) {
        throw StandardBomWeightRepeated.of(
          given.componentId.asString(),
          given.materialId.asString(),
        );
      }
      weightOf.set(key, given.weight);
    }
    const missing: MissingStandardBomWeight[] = weighable
      .filter(
        (line) =>
          !weightOf.has(StandardBom.keyOf(line.componentId, line.materialId)),
      )
      .map(({ componentName, materialName }) => ({
        componentName,
        materialName,
      }));
    if (missing.length > 0) {
      throw StandardBomWeightMissing.of(missing);
    }
    return lines.map((component) =>
      StandardBomComponentLine.of(
        component.componentId,
        component.name,
        component.materials.map((material) =>
          StandardBomMaterialLine.of(
            material.materialId,
            material.name,
            weightOf.get(
              StandardBom.keyOf(component.componentId, material.materialId),
            ) as Weight,
          ),
        ),
      ),
    );
  }

  private static keyOf(componentId: Identity, materialId: Identity): string {
    return `${componentId.asString()}\u0000${materialId.asString()}`;
  }

  /** Whether it weighs this MI's lines. */
  public isOf(manufacturingInstructionId: Identity): boolean {
    return this._manufacturingInstructionId.equals(manufacturingInstructionId);
  }

  /**
   * Whether `weights` name another set of lines than its own — one too many,
   * one too few or another in place of one — whatever their grams and
   * order. Weighing other lines changes its composition, which on a
   * standard BOM in use is never a correction (`EditStandardBomHandler`).
   */
  public changesLines(
    weights: readonly Pick<StandardBomWeight, 'componentId' | 'materialId'>[],
  ): boolean {
    const own = new Set(
      this._components.flatMap((component) =>
        component
          .materials()
          .map((material) =>
            standardBomLineKey(component.componentId(), material.materialId()),
          ),
      ),
    );
    const given = new Set(
      weights.map(({ componentId, materialId }) =>
        standardBomLineKey(componentId, materialId),
      ),
    );
    return given.size !== own.size || [...given].some((line) => !own.has(line));
  }

  /** A programmer's mistake: the particulars of another MI than its own. */
  private static assertOfTheMi(
    manufacturingInstructionId: Identity,
    mi: MiReference,
  ): void {
    if (!mi.manufacturingInstructionId().equals(manufacturingInstructionId)) {
      throw new Error(
        `The particulars of MI ${mi.manufacturingInstructionId().asString()} given for a standard BOM of MI ${manufacturingInstructionId.asString()}`,
      );
    }
  }

  private snapshot(mi: MiReference): StandardBomSnapshot {
    return {
      manufacturingInstructionId: this._manufacturingInstructionId.asString(),
      miCode: mi.miCode().asString(),
      standardLength: mi.standardLength().asNumber(),
      active: this._active,
      description: this._description,
      productName: mi.productName(),
      components: StandardBom.compositionSnapshotOf(this._components),
    };
  }

  private static compositionSnapshotOf(
    components: readonly StandardBomComponentLine[],
  ): StandardBomComponentSnapshot[] {
    return components.map((component) => ({
      name: component.name(),
      materials: component.materials().map((material) => ({
        name: material.name(),
        weightInGrams: material.weight().asGrams(),
      })),
    }));
  }

  private static sameWeights(
    current: readonly StandardBomComponentLine[],
    next: readonly StandardBomComponentLine[],
  ): boolean {
    return (
      current.length === next.length &&
      current.every((line, index) => line.equals(next[index]))
    );
  }

  private static noteChange(
    changes: StandardBomFieldChange[],
    field: string,
    previousValue: string,
    newValue: string,
  ): void {
    if (previousValue !== newValue) {
      changes.push({ field, previousValue, newValue });
    }
  }
}
