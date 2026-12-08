import { AggregateRoot, Identity } from '@framework/domain';

import {
  ManufacturingInstructionSnapshot,
  MiComponentSnapshot,
  MiCompositionReplacement,
  MiFieldChange,
} from './events/manufacturing-instruction.snapshot';
import { ManufacturingInstructionDeleted } from './events/manufacturing-instruction-deleted.event';
import { ManufacturingInstructionEdited } from './events/manufacturing-instruction-edited.event';
import { ManufacturingInstructionRegistered } from './events/manufacturing-instruction-registered.event';
import { ManufacturingInstructionMustHaveAtLeastOneComponent } from './exceptions/manufacturing-instruction-must-have-at-least-one-component.exception';
import { MiCompositionDuplicateEntry } from './exceptions/mi-composition-duplicate-entry.exception';
import { MiCompositionEntryClaimedTwice } from './exceptions/mi-composition-entry-claimed-twice.exception';
import { MiCode } from './value/mi-code.vo';
import { MiComponentLine } from './value/mi-component-line.vo';
import {
  AddedMiLine,
  MiCompositionCorrection,
  RemovedMiComponent,
  RemovedMiMaterial,
  ReplacedMiComponent,
  ReplacedMiMaterial,
} from './value/mi-composition-correction';
import { MiProduct } from './value/mi-product.vo';
import { MiRecipe } from './value/mi-recipe';
import { MiReference } from './value/mi-reference.vo';
import { MiRevision, MiRevisionRequest } from './value/mi-revision';
import { RevisedComponentLine } from './value/revised-component-line.vo';
import { StandardLength } from './value/standard-length.vo';

/** An MI as it is registered or stored. */
export interface ManufacturingInstructionDefinition {
  readonly miCode: MiCode;
  readonly standardLength: StandardLength;
  readonly product: MiProduct;
  readonly components: MiComponentLine[];
}

/** An edit of an MI: its fields as the edit leaves them, its composition when sent. */
export interface ManufacturingInstructionRevision {
  readonly miCode: MiCode;
  readonly standardLength: StandardLength;
  readonly product: MiProduct;
  readonly components?: MiComponentLine[];
}

/**
 * Manufacturing information («روش تولید», ADR 0011): how one product is made
 * — its MI code, its standard length and its composition, the components and
 * each one's materials, in order. It owns the recipe the product used to
 * own; standard BOMs weigh it and daily BOMs are registered against it.
 *
 * Invariants: at least one component, each with at least one material; no
 * component twice, and no material twice in one component.
 */
export class ManufacturingInstruction extends AggregateRoot {
  private constructor(
    id: Identity,
    private _miCode: MiCode,
    private _standardLength: StandardLength,
    private _product: MiProduct,
    private _components: MiComponentLine[],
  ) {
    super(id);
  }

  public static register(
    definition: ManufacturingInstructionDefinition,
    id: Identity = Identity.new(),
  ): ManufacturingInstruction {
    ManufacturingInstruction.assertHasAtLeastOneComponent(
      definition.components,
    );
    ManufacturingInstruction.assertNoDuplicateEntry(definition.components);
    const mi = new ManufacturingInstruction(
      id,
      definition.miCode,
      definition.standardLength,
      definition.product,
      definition.components,
    );
    mi.recordThat(
      new ManufacturingInstructionRegistered(mi.id.asString(), mi.snapshot()),
    );
    return mi;
  }

  /** Rehydrates a stored MI; records no event. */
  public static fromPersistence(
    id: Identity,
    definition: ManufacturingInstructionDefinition,
  ): ManufacturingInstruction {
    return new ManufacturingInstruction(
      id,
      definition.miCode,
      definition.standardLength,
      definition.product,
      definition.components,
    );
  }

  /**
   * An edit of its fields and, when sent, its composition — one
   * `ManufacturingInstructionEdited` for whatever really changed, none when
   * nothing did. The composition sent is
   *
   * - **the same** lines, by id, in the same order — no change;
   * - **a reordering** (issue #122): its own lines laid out in the new order,
   *   keeping the names they recorded — one `componentOrder` line;
   * - anything else — **a new composition**, replacing it wholesale, carried
   *   before and after.
   *
   * Whether the edit is allowed on an MI in use is told by
   * `classifyRevision()`.
   */
  public edit(revision: ManufacturingInstructionRevision): void {
    const changes = this.fieldChangesTo(revision);
    let replacedComposition: MiCompositionReplacement | null = null;
    let components = this._components;
    const sent = revision.components;
    if (sent !== undefined && !this.holdsTheSameLines(sent)) {
      ManufacturingInstruction.assertHasAtLeastOneComponent(sent);
      ManufacturingInstruction.assertNoDuplicateEntry(sent);
      const reordered = this.ownLinesIn(sent);
      if (reordered === null) {
        replacedComposition = {
          previous: ManufacturingInstruction.compositionSnapshotOf(
            this._components,
          ),
          current: ManufacturingInstruction.compositionSnapshotOf(sent),
        };
        components = sent;
      } else {
        changes.push({
          field: 'componentOrder',
          previousValue: ManufacturingInstruction.orderOf(this._components),
          newValue: ManufacturingInstruction.orderOf(reordered),
        });
        components = reordered;
      }
    }

    this._miCode = revision.miCode;
    this._standardLength = revision.standardLength;
    this._product = revision.product;
    this._components = components;
    if (changes.length === 0 && replacedComposition === null) {
      return;
    }
    this.recordThat(
      new ManufacturingInstructionEdited(
        this.id.asString(),
        this._miCode.asString(),
        changes,
        replacedComposition,
      ),
    );
  }

  /**
   * The System Admin's correction of its composition in use (issues #136,
   * #147): the corrected composition — its kept lines keeping the names they
   * recorded, its removed lines gone — and its fields as the same edit
   * leaves them (a corrected standard length, issue #126; another MI code or
   * product, issue #147), in one `ManufacturingInstructionEdited`. Refused when `revised` is no
   * correction (`compositionCorrectionBy()`, which also refuses two lines
   * standing for one and a line replaced by one it removes), as
   * `ManufacturingInstructionMustHaveAtLeastOneComponent` when its removals
   * leave no component (issue #147), and as `MiCompositionDuplicateEntry`
   * when it would hold a component twice, or a material twice in one
   * component; nothing changes then.
   */
  public correctComposition(
    revised: readonly RevisedComponentLine[],
    revisedFields?: Omit<ManufacturingInstructionRevision, 'components'>,
  ): void {
    const fields = revisedFields ?? {
      miCode: this._miCode,
      standardLength: this._standardLength,
      product: this._product,
    };
    if (this.compositionCorrectionBy(revised) === null) {
      throw new Error('The edited composition is no correction');
    }
    const corrected = this.correctedLines(revised);
    ManufacturingInstruction.assertHasAtLeastOneComponent(corrected);
    ManufacturingInstruction.assertNoDuplicateEntry(corrected);
    const changes = this.fieldChangesTo(fields);
    const previous = this._components;
    this._miCode = fields.miCode;
    this._standardLength = fields.standardLength;
    this._product = fields.product;
    this._components = corrected;
    this.recordThat(
      new ManufacturingInstructionEdited(
        this.id.asString(),
        this._miCode.asString(),
        changes,
        {
          previous: ManufacturingInstruction.compositionSnapshotOf(previous),
          current: ManufacturingInstruction.compositionSnapshotOf(corrected),
        },
      ),
    );
  }

  /**
   * What `request` does to it (`MiRevision`): its composition left as it is,
   * reordered, corrected — only when `correctionGranted`, the System Admin's
   * confirmed correction — or replaced; and whether the edit changes only
   * what may change on an MI in use, its composition changed, if at all, by
   * a reordering or a correction. Its MI code and product may change on an
   * MI in use only as the System Admin's correction (issue #147): anyone
   * else's edit must keep them. The one answer both the lock on an MI in use
   * and `revise()` go by.
   */
  public classifyRevision(
    request: MiRevisionRequest,
    correctionGranted: boolean,
  ): MiRevision {
    const identity = {
      keepsIdentity:
        request.miCode.equals(this._miCode) &&
        request.productId.equals(this._product.productId()),
      correctionGranted,
    };
    const revised = request.components;
    if (revised === undefined) {
      return MiRevision.of(request, 'unchanged', identity);
    }
    if (revised === null) {
      return MiRevision.of(request, 'replacement', identity);
    }
    const lines = revised.map((line) => line.line());
    if (this.holdsTheSameLines(lines)) {
      return MiRevision.of(request, 'unchanged', identity);
    }
    if (this.ownLinesIn(lines) !== null) {
      return MiRevision.of(
        request,
        'reorder',
        identity,
        lines.map((line) => line.componentId().asString()),
      );
    }
    const correction = correctionGranted
      ? this.compositionCorrectionBy(revised)
      : null;
    if (correction !== null) {
      return MiRevision.of(
        request,
        'correction',
        identity,
        undefined,
        correction,
      );
    }
    return MiRevision.of(request, 'replacement', identity);
  }

  /**
   * Applies `revision`, told apart by `classifyRevision()`, with `product`
   * — the product it names, as resolved: a correction keeps the names its
   * kept lines recorded (`correctComposition()`); anything else is an
   * `edit()`.
   */
  public revise(revision: MiRevision, product: MiProduct): void {
    const request = revision.request();
    if (!product.productId().equals(request.productId)) {
      throw new Error(
        `The edit was told with product ${request.productId.asString()}, not ${product.productId().asString()}`,
      );
    }
    const fields = {
      miCode: request.miCode,
      standardLength: request.standardLength,
      product,
    };
    if (request.components === null) {
      throw new Error('The edited composition was never resolved');
    }
    if (revision.kind() === 'correction') {
      this.correctComposition(request.components ?? [], fields);
      return;
    }
    this.edit({
      ...fields,
      components: request.components?.map((line) => line.line()),
    });
  }

  /**
   * Whether `components` is a reordering of its composition (issue #122):
   * the same components, each with the same materials in the same order, by
   * id, laid out in another order. Its composition resent as it is is not
   * one.
   */
  public reordersComponents(components: readonly MiComponentLine[]): boolean {
    return (
      !this.holdsTheSameLines(components) &&
      this.ownLinesIn(components) !== null
    );
  }

  /**
   * What the edited composition `revised` corrects (issues #136, #147), or
   * `null` when it is no correction: a correction adds, replaces or removes
   * at least one line — a reordering may ride along. A removal is a current
   * component neither kept (by id) nor replaced, or a current material of a
   * kept or replaced component neither kept nor replaced there; a line
   * removed and added again by name is both. A removed component's
   * materials go with it and are not listed again. Names are those the
   * corrected composition stores; positions are 0-based in it. Refused as
   * `MiCompositionEntryClaimedTwice` when two lines stand for one, and as
   * `MiCompositionDuplicateEntry` when a line is replaced by one the same
   * correction removes — the daily BOMs, which keep a removed line, would
   * hold it twice.
   */
  public compositionCorrectionBy(
    revised: readonly RevisedComponentLine[],
  ): MiCompositionCorrection | null {
    ManufacturingInstruction.assertEachLineStoodForOnce(revised);
    const { removedComponents, removedMaterials } = this.removalsBy(revised);
    const corrected = this.correctedLines(revised);
    const added: AddedMiLine[] = [];
    const replacedComponents: ReplacedMiComponent[] = [];
    const replacedMaterials: ReplacedMiMaterial[] = [];
    for (const [componentPosition, component] of revised.entries()) {
      const line = corrected[componentPosition];
      const componentId = line.componentId().asString();
      const previousComponentId = component.replaces();
      if (previousComponentId !== null) {
        replacedComponents.push({
          previousComponentId: previousComponentId.asString(),
          componentId,
          name: line.name(),
        });
      }
      for (const [materialPosition, material] of component
        .materials()
        .entries()) {
        const materialLine = line.materials()[materialPosition];
        const previousMaterialId = material.replaces();
        if (material.isAdded()) {
          added.push({
            componentId,
            componentName: line.name(),
            materialId: materialLine.materialId().asString(),
            materialName: materialLine.name(),
            componentPosition,
            materialPosition,
          });
        } else if (previousMaterialId !== null) {
          replacedMaterials.push({
            componentId,
            previousMaterialId: previousMaterialId.asString(),
            materialId: materialLine.materialId().asString(),
            name: materialLine.name(),
          });
        }
      }
    }
    ManufacturingInstruction.assertNoneReplacedByARemovedLine(
      corrected,
      { replacedComponents, replacedMaterials },
      { removedComponents, removedMaterials },
    );
    if (
      added.length === 0 &&
      replacedComponents.length === 0 &&
      replacedMaterials.length === 0 &&
      removedComponents.length === 0 &&
      removedMaterials.length === 0
    ) {
      return null;
    }
    return {
      added,
      replacedComponents,
      replacedMaterials,
      removedComponents,
      removedMaterials,
      finalComposition: corrected.map((line) => ({
        componentId: line.componentId().asString(),
        materialIds: line
          .materials()
          .map((material) => material.materialId().asString()),
      })),
    };
  }

  public delete(): void {
    this.recordThat(
      new ManufacturingInstructionDeleted(this.id.asString(), this.snapshot()),
    );
  }

  public miCode(): MiCode {
    return this._miCode;
  }

  public standardLength(): StandardLength {
    return this._standardLength;
  }

  public product(): MiProduct {
    return this._product;
  }

  public components(): MiComponentLine[] {
    return this._components;
  }

  /** What a standard BOM of it is registered against. */
  public recipe(): MiRecipe {
    return {
      manufacturingInstructionId: this.id,
      components: this._components,
    };
  }

  /** Its particulars, as a standard BOM's events carry them. */
  public reference(): MiReference {
    return MiReference.of(
      this.id,
      this._miCode,
      this._standardLength,
      this._product.name(),
    );
  }

  private fieldChangesTo(
    revision: Omit<ManufacturingInstructionRevision, 'components'>,
  ): MiFieldChange[] {
    const changes: MiFieldChange[] = [];
    const note = (field: string, previousValue: string, newValue: string) => {
      if (previousValue !== newValue) {
        changes.push({ field, previousValue, newValue });
      }
    };
    note('miCode', this._miCode.asString(), revision.miCode.asString());
    note(
      'standardLength',
      String(this._standardLength.asNumber()),
      String(revision.standardLength.asNumber()),
    );
    note(
      'productId',
      this._product.productId().asString(),
      revision.product.productId().asString(),
    );
    note('productName', this._product.name(), revision.product.name());
    note(
      'productCode',
      this._product.code() ?? '',
      revision.product.code() ?? '',
    );
    return changes;
  }

  private snapshot(): ManufacturingInstructionSnapshot {
    return {
      miCode: this._miCode.asString(),
      standardLength: this._standardLength.asNumber(),
      productId: this._product.productId().asString(),
      productName: this._product.name(),
      productCode: this._product.code(),
      components: ManufacturingInstruction.compositionSnapshotOf(
        this._components,
      ),
    };
  }

  private holdsTheSameLines(components: readonly MiComponentLine[]): boolean {
    return (
      components.length === this._components.length &&
      components.every((component, index) =>
        ManufacturingInstruction.sameLine(component, this._components[index]),
      )
    );
  }

  /**
   * Its own lines laid out in the order of `components`, each matched to one
   * line not yet taken — or `null` when `components` is not a permutation of
   * them.
   */
  private ownLinesIn(
    components: readonly MiComponentLine[],
  ): MiComponentLine[] | null {
    if (components.length !== this._components.length) {
      return null;
    }
    const remaining = [...this._components];
    const ordered: MiComponentLine[] = [];
    for (const component of components) {
      const index = remaining.findIndex((own) =>
        ManufacturingInstruction.sameLine(own, component),
      );
      if (index === -1) {
        return null;
      }
      ordered.push(...remaining.splice(index, 1));
    }
    return ordered;
  }

  /**
   * The current lines `revised` removes: each current component no line
   * stands for, and each current material of a component a line stands for
   * (kept or replaced) that none of that line's materials stands for —
   * named by the component's id after any replacement.
   */
  private removalsBy(revised: readonly RevisedComponentLine[]): {
    removedComponents: RemovedMiComponent[];
    removedMaterials: RemovedMiMaterial[];
  } {
    const removedComponents: RemovedMiComponent[] = [];
    const removedMaterials: RemovedMiMaterial[] = [];
    for (const current of this._components) {
      const standingFor = revised.find((line) =>
        line.standsFor()?.equals(current.componentId()),
      );
      if (standingFor === undefined) {
        removedComponents.push({
          componentId: current.componentId().asString(),
        });
        continue;
      }
      for (const material of current.materials()) {
        const kept = standingFor
          .materials()
          .some((line) => line.standsFor()?.equals(material.materialId()));
        if (!kept) {
          removedMaterials.push({
            componentId: standingFor.componentId().asString(),
            materialId: material.materialId().asString(),
          });
        }
      }
    }
    return { removedComponents, removedMaterials };
  }

  /**
   * `revised` as the MI would store it: a kept component, and a kept
   * material, take the line the MI recorded (its name included).
   */
  private correctedLines(
    revised: readonly RevisedComponentLine[],
  ): MiComponentLine[] {
    return revised.map((component) => {
      const stoodFor = component.standsFor();
      const current =
        stoodFor === null
          ? undefined
          : this._components.find((line) =>
              line.componentId().equals(stoodFor),
            );
      const keptComponent =
        current !== undefined && component.replaces() === null;
      const materials = component.materials().map((material) => {
        const keptMaterial =
          material.standsFor() !== null && material.replaces() === null;
        const recorded = keptMaterial
          ? current
              ?.materials()
              .find((line) =>
                line.materialId().equals(material.line().materialId()),
              )
          : undefined;
        return recorded ?? material.line();
      });
      return MiComponentLine.of(
        component.componentId(),
        keptComponent ? current.name() : component.name(),
        materials,
      );
    });
  }

  private static assertEachLineStoodForOnce(
    revised: readonly RevisedComponentLine[],
  ): void {
    const claimedComponent = ManufacturingInstruction.firstRepeated(
      revised.filter((line) => line.standsFor() !== null),
      (line) => line.standsFor() as Identity,
    );
    if (claimedComponent !== undefined) {
      throw MiCompositionEntryClaimedTwice.forComponent(
        (claimedComponent.standsFor() as Identity).asString(),
      );
    }
    for (const component of revised) {
      const claimedMaterial = ManufacturingInstruction.firstRepeated(
        component.materials().filter((line) => line.standsFor() !== null),
        (line) => line.standsFor() as Identity,
      );
      if (claimedMaterial !== undefined) {
        throw MiCompositionEntryClaimedTwice.forMaterial(
          (claimedMaterial.standsFor() as Identity).asString(),
        );
      }
    }
  }

  /**
   * Refuses a line replaced by one the same correction removes (issue
   * #147): the daily BOMs, which keep a removed line, would hold it twice.
   */
  private static assertNoneReplacedByARemovedLine(
    corrected: readonly MiComponentLine[],
    replaced: Pick<
      MiCompositionCorrection,
      'replacedComponents' | 'replacedMaterials'
    >,
    removed: Pick<
      MiCompositionCorrection,
      'removedComponents' | 'removedMaterials'
    >,
  ): void {
    const named = (componentId: string) =>
      corrected.find((line) => line.componentId().asString() === componentId);
    const component = replaced.replacedComponents.find(({ componentId }) =>
      removed.removedComponents.some(
        (line) => line.componentId === componentId,
      ),
    );
    if (component !== undefined) {
      throw MiCompositionDuplicateEntry.forComponent(component.name);
    }
    const material = replaced.replacedMaterials.find(
      ({ componentId, materialId }) =>
        removed.removedMaterials.some(
          (line) =>
            line.componentId === componentId && line.materialId === materialId,
        ),
    );
    if (material !== undefined) {
      throw MiCompositionDuplicateEntry.forMaterial(
        named(material.componentId)?.name() ?? '',
        material.name,
      );
    }
  }

  private static assertNoDuplicateEntry(
    components: readonly MiComponentLine[],
  ): void {
    const duplicateComponent = ManufacturingInstruction.firstRepeated(
      components,
      (line) => line.componentId(),
    );
    if (duplicateComponent !== undefined) {
      throw MiCompositionDuplicateEntry.forComponent(duplicateComponent.name());
    }
    for (const component of components) {
      const duplicateMaterial = ManufacturingInstruction.firstRepeated(
        component.materials(),
        (line) => line.materialId(),
      );
      if (duplicateMaterial !== undefined) {
        throw MiCompositionDuplicateEntry.forMaterial(
          component.name(),
          duplicateMaterial.name(),
        );
      }
    }
  }

  private static assertHasAtLeastOneComponent(
    components: readonly MiComponentLine[],
  ): void {
    if (components.length === 0) {
      throw ManufacturingInstructionMustHaveAtLeastOneComponent.create();
    }
  }

  /** The first of `lines` whose id an earlier one already has. */
  private static firstRepeated<Line>(
    lines: readonly Line[],
    idOf: (line: Line) => Identity,
  ): Line | undefined {
    return lines.find((line, index) =>
      lines.slice(0, index).some((earlier) => idOf(earlier).equals(idOf(line))),
    );
  }

  private static sameLine(left: MiComponentLine, right: MiComponentLine) {
    const leftMaterials = left.materials();
    const rightMaterials = right.materials();
    return (
      left.componentId().equals(right.componentId()) &&
      leftMaterials.length === rightMaterials.length &&
      leftMaterials.every((material, index) =>
        material.materialId().equals(rightMaterials[index].materialId()),
      )
    );
  }

  private static orderOf(components: readonly MiComponentLine[]): string {
    return components.map((component) => component.name()).join('، ');
  }

  private static compositionSnapshotOf(
    components: readonly MiComponentLine[],
  ): MiComponentSnapshot[] {
    return components.map((component) => ({
      name: component.name(),
      materials: component
        .materials()
        .map((material) => ({ name: material.name() })),
    }));
  }
}
