import { AggregateRoot, Identity } from '@framework/domain';

import { ProductComponentSnapshot } from './events/product-component.snapshot';
import { ProductComponentsReordered } from './events/product-components-reordered.event';
import { ProductComponentsUpdated } from './events/product-components-updated.event';
import { ProductCompositionCorrected } from './events/product-composition-corrected.event';
import { ProductDeleted } from './events/product-deleted.event';
import { ProductFullNameChanged } from './events/product-full-name-changed.event';
import { ProductMoved } from './events/product-moved.event';
import { ProductRegistered } from './events/product-registered.event';
import { ProductRenamed } from './events/product-renamed.event';
import { ProductCompositionDuplicateEntry } from './exceptions/product-composition-duplicate-entry.exception';
import { ProductCompositionEntryClaimedTwice } from './exceptions/product-composition-entry-claimed-twice.exception';
import { ProductComponentLine } from './value/product-component-line.vo';
import {
  AddedProductLine,
  ProductCompositionCorrection,
  ReplacedProductComponent,
  ReplacedProductMaterial,
} from './value/product-composition-correction';
import { ProductName } from './value/product-name.vo';
import { RevisedComponentLine } from './value/revised-component-line.vo';
import { TreeNodeCode } from './value/tree-node-code.vo';
import { TreePath } from './value/tree-path.vo';

/**
 * Where a stored product sits in the product tree: its folder (`null` for the
 * root) and the full name and code stored for it — stored, not computed at
 * read time, since other modules snapshot them and uniqueness is indexed on
 * them.
 */
export interface StoredProductLocation {
  readonly folderId: Identity | null;
  readonly fullName: string;
  /** `null` only for a product not yet carried over (see `code()`). */
  readonly fullCode: string | null;
}

export class Product extends AggregateRoot {
  private constructor(
    id: Identity,
    private _name: ProductName,
    // `null` only for a product stored before the product tree and not yet
    // carried over (`product_tree_backfill`); see `code()`.
    private _code: TreeNodeCode | null,
    private _location: StoredProductLocation,
    private _components: ProductComponentLine[],
  ) {
    super(id);
  }

  /**
   * A new product, a leaf at the end of `location` (the root when it leads
   * nowhere). Its place among its siblings and its full name's uniqueness
   * are the handler's to check, under the parent's lock.
   */
  public static register(
    name: ProductName,
    code: TreeNodeCode,
    location: TreePath,
    components: ProductComponentLine[],
  ): Product {
    Product.assertHasAtLeastOneComponent(components);
    Product.assertNoDuplicateEntry(components);
    const placed = Product.locationAt(location, name, code);
    const product = new Product(Identity.new(), name, code, placed, components);
    product.recordThat(
      new ProductRegistered(
        product.id.asString(),
        name.asString(),
        Product.snapshotOf(components),
        code.asString(),
        placed.folderId?.asString() ?? null,
        placed.fullName,
        placed.fullCode,
      ),
    );
    return product;
  }

  /**
   * Rehydrates a `Product` from storage — for `PrismaProductRepository`'s
   * `toDomain()` only. Unlike `register()`, this records no event: loading
   * an existing row is not a new business fact.
   */
  public static fromPersistence(
    id: Identity,
    name: ProductName,
    code: TreeNodeCode | null,
    location: StoredProductLocation,
    components: ProductComponentLine[],
  ): Product {
    return new Product(id, name, code, { ...location }, components);
  }

  /**
   * Gives the product its own name and code, at the end of `location` — its
   * current folder's path, or another folder's for a move. A change of name
   * or code is recorded as `ProductRenamed`, a change of folder as
   * `ProductMoved`, the rename first; nothing changed records nothing.
   */
  public relocate(
    name: ProductName,
    code: TreeNodeCode,
    location: TreePath,
  ): void {
    const previousName = this._name;
    const previousCode = this._code;
    const previous = this._location;
    const next = Product.locationAt(location, name, code);
    this._name = name;
    this._code = code;
    this._location = next;
    if (
      !name.equals(previousName) ||
      previousCode === null ||
      !code.equals(previousCode)
    ) {
      this.recordThat(
        new ProductRenamed(
          this.id.asString(),
          previousName.asString(),
          name.asString(),
          previousCode?.asString() ?? '',
          code.asString(),
        ),
      );
    }
    if (!Product.sameFolder(previous.folderId, next.folderId)) {
      this.recordThat(
        new ProductMoved(
          this.id.asString(),
          previous.folderId?.asString() ?? null,
          next.folderId?.asString() ?? null,
          previous.fullName,
          next.fullName,
          previous.fullCode ?? '',
          next.fullCode,
        ),
      );
    }
  }

  /**
   * Takes the full name and code its folder's path now gives it, after the
   * folder `causedByFolderId` above it was renamed, re-coded or moved, and
   * records `ProductFullNameChanged` — its identity as people read it
   * changed, though nobody edited it. The same full name and code record
   * nothing.
   */
  public followLocation(location: TreePath, causedByFolderId: Identity): void {
    this.assertSitsAtEndOf(location);
    const previous = this._location;
    const next = Product.locationAt(location, this._name, this.ownCode());
    this._location = next;
    if (
      previous.fullName === next.fullName &&
      previous.fullCode === next.fullCode
    ) {
      return;
    }
    this.recordThat(
      new ProductFullNameChanged(
        this.id.asString(),
        previous.fullName,
        next.fullName,
        previous.fullCode ?? '',
        next.fullCode,
        causedByFolderId.asString(),
      ),
    );
  }

  /**
   * Gives the product the composition `components`, which is one of three
   * things:
   *
   * - **the same** components and materials, by id, in the same order — no
   *   change, no event;
   * - **a reordering** (issue #122): the same lines in another order, each
   *   component keeping its own materials in their order — the product's
   *   own lines are laid out in the new order (keeping the names they
   *   recorded) and `ProductComponentsReordered` is recorded;
   * - anything else — **a new composition**, replacing the previous one
   *   wholesale rather than merged with it, recorded as
   *   `ProductComponentsUpdated`.
   */
  public updateComponents(components: ProductComponentLine[]): void {
    Product.assertHasAtLeastOneComponent(components);
    if (this.changesOnlyCorrectableFields(components)) {
      return;
    }
    // After the "same lines" case, so a product stored with a duplicate
    // before the invariant can still be resaved as it is.
    Product.assertNoDuplicateEntry(components);
    const reordered = this.ownLinesIn(components);
    if (reordered !== null) {
      const previous = this._components;
      this._components = reordered;
      this.recordThat(
        new ProductComponentsReordered(
          this.id.asString(),
          Product.namesOf(previous),
          Product.namesOf(reordered),
          Product.componentIdsOf(reordered),
        ),
      );
      return;
    }
    this._components = components;
    this.recordThat(
      new ProductComponentsUpdated(
        this.id.asString(),
        Product.componentIdsOf(components),
      ),
    );
  }

  /**
   * Whether `components` is a reordering of the product's composition
   * (issue #122): the same components, each with the same materials in the
   * same order, by id, laid out in another order. The composition resent
   * as it is is not one.
   */
  public reordersComponents(
    components: readonly ProductComponentLine[],
  ): boolean {
    return (
      !this.changesOnlyCorrectableFields(components) &&
      this.ownLinesIn(components) !== null
    );
  }

  /**
   * What the edited composition `revised` corrects (issue #136), or `null`
   * when it is no correction: a correction adds or replaces at least one
   * line — a reordering may ride along — and removes none. A removal is a
   * current component neither kept (by id) nor replaced, or a current
   * material of a kept or replaced component neither kept nor replaced
   * there; a line removed and added again by name is still one. Names are
   * those the corrected composition stores (a kept line keeps the name it
   * recorded); positions are 0-based in it.
   */
  public compositionCorrectionBy(
    revised: readonly RevisedComponentLine[],
  ): ProductCompositionCorrection | null {
    if (this.removesAnyLine(revised)) {
      return null;
    }
    const corrected = this.correctedLines(revised);
    const added: AddedProductLine[] = [];
    const replacedComponents: ReplacedProductComponent[] = [];
    const replacedMaterials: ReplacedProductMaterial[] = [];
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
    if (
      added.length === 0 &&
      replacedComponents.length === 0 &&
      replacedMaterials.length === 0
    ) {
      return null;
    }
    return {
      added,
      replacedComponents,
      replacedMaterials,
      finalComposition: corrected.map((line) => ({
        componentId: line.componentId().asString(),
        materialIds: line
          .materials()
          .map((material) => material.materialId().asString()),
      })),
    };
  }

  /**
   * The System Admin's correction of the product's composition (issue
   * #136), with its name — corrected too, or as it is: the product takes the
   * corrected composition (its kept lines keeping the names they recorded)
   * and records one `ProductCompositionCorrected`, the name change included,
   * so the edit reads as one audit entry. `location` is the path to the
   * folder it sits in, for the full name the corrected name gives it (a move
   * in the same edit is `relocate()`'s). Refused when `revised` is no
   * correction (`compositionCorrectionBy()`), and — as
   * `ProductCompositionDuplicateEntry` — when it would hold a component
   * twice, or a material twice in one component; nothing changes then.
   */
  public correctComposition(
    name: ProductName,
    revised: readonly RevisedComponentLine[],
    location: TreePath,
  ): void {
    this.assertSitsAtEndOf(location);
    if (this.compositionCorrectionBy(revised) === null) {
      throw new Error('The edited composition is no correction');
    }
    Product.assertEachLineStoodForOnce(revised);
    const corrected = this.correctedLines(revised);
    Product.assertNoDuplicateEntry(corrected);
    const previousName = this._name;
    const previous = this._components;
    this._location = Product.locationAt(location, name, this.ownCode());
    this._name = name;
    this._components = corrected;
    this.recordThat(
      new ProductCompositionCorrected(
        this.id.asString(),
        Product.snapshotOf(previous),
        Product.snapshotOf(corrected),
        previousName.asString(),
        name.asString(),
      ),
    );
  }

  /**
   * Hard delete: nothing else references a product yet, so the row is
   * removed outright by the repository's `delete()` rather than kept
   * behind a flag — mirroring `Component.delete()` and `Material.delete()`.
   * The underlying `Component`/`Material` master rows are left in place:
   * they are standalone aggregates with their own lifecycle and outlive
   * the product that once composed them.
   */
  public delete(): void {
    this.recordThat(
      new ProductDeleted(
        this.id.asString(),
        this._name.asString(),
        Product.snapshotOf(this._components),
        this._code?.asString() ?? null,
        this._location.fullName,
        this._location.fullCode,
      ),
    );
  }

  public name(): ProductName {
    return this._name;
  }

  /**
   * Its own code — `null` only for a product stored before the product tree
   * and not yet carried over: the `product_tree_backfill` migration gives
   * every such row one, so in production none is left; only the test stack
   * can still create one, to exercise that carry-over. Such a product sits
   * at the root, its name its full name, its full code `null` too.
   */
  public code(): TreeNodeCode | null {
    return this._code;
  }

  /** The folder the product sits in — `null` for the root. */
  public folderId(): Identity | null {
    return this._location.folderId;
  }

  /**
   * Whether an edit asking for this folder would move it (issue #137):
   * `null` is the root, and none given — or its own folder resent — is no
   * move.
   */
  public wouldMoveTo(folderId: Identity | null | undefined): boolean {
    return (
      folderId !== undefined &&
      !Product.sameFolder(folderId, this._location.folderId)
    );
  }

  /** Its path's names and its own, joined by one space. */
  public fullName(): string {
    return this._location.fullName;
  }

  /** Its path's codes and its own, joined by `/` (`null` as `code()` is). */
  public fullCode(): string | null {
    return this._location.fullCode;
  }

  /**
   * Whether any of the product's components carries this material — what
   * refuses reverting a bulk import whose registered material a product has
   * since been composed with.
   */
  public usesMaterial(materialId: Identity): boolean {
    return this._components.some((component) =>
      component
        .materials()
        .some((material) => material.materialId().equals(materialId)),
    );
  }

  public components(): ProductComponentLine[] {
    return this._components;
  }

  /**
   * Whether an edit giving `components` (or none) changes nothing but the
   * product's correctable field, its name (issue #110): its composition is
   * the same components and materials, by id, in the same order. The names
   * the lines recorded are snapshots and play no part.
   */
  public changesOnlyCorrectableFields(
    components: readonly ProductComponentLine[] | undefined,
  ): boolean {
    if (components === undefined) {
      return true;
    }
    return (
      components.length === this._components.length &&
      components.every((component, index) =>
        Product.sameLine(component, this._components[index]),
      )
    );
  }

  /**
   * The product's own lines laid out in the order of `components`, each
   * matched by `sameLine` to one line not yet taken — or `null` when
   * `components` is not a permutation of them.
   */
  private ownLinesIn(
    components: readonly ProductComponentLine[],
  ): ProductComponentLine[] | null {
    if (components.length !== this._components.length) {
      return null;
    }
    const remaining = [...this._components];
    const ordered: ProductComponentLine[] = [];
    for (const component of components) {
      const index = remaining.findIndex((own) =>
        Product.sameLine(own, component),
      );
      if (index === -1) {
        return null;
      }
      ordered.push(...remaining.splice(index, 1));
    }
    return ordered;
  }

  /**
   * Whether `revised` leaves out one of the product's current components,
   * or a current material of a component it keeps or replaces.
   */
  private removesAnyLine(revised: readonly RevisedComponentLine[]): boolean {
    return this._components.some((current) => {
      const standingFor = revised.filter((line) =>
        line.standsFor()?.equals(current.componentId()),
      );
      return (
        standingFor.length === 0 ||
        current
          .materials()
          .some(
            (material) =>
              !Product.anyStandsForMaterial(standingFor, material.materialId()),
          )
      );
    });
  }

  /** Whether a material of one of `lines` stands for the material `materialId`. */
  private static anyStandsForMaterial(
    lines: readonly RevisedComponentLine[],
    materialId: Identity,
  ): boolean {
    return lines
      .flatMap((line) => line.materials())
      .some((material) => material.standsFor()?.equals(materialId));
  }

  /**
   * `revised` as the product would store it: a kept component, and a kept
   * material, take the line the product recorded (its name included).
   */
  private correctedLines(
    revised: readonly RevisedComponentLine[],
  ): ProductComponentLine[] {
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
      return ProductComponentLine.of(
        component.componentId(),
        keptComponent ? current.name() : component.name(),
        materials,
      );
    });
  }

  /**
   * Refuses, as `ProductCompositionEntryClaimedTwice`, a current component —
   * or a current material within one component — that more than one line of
   * `revised` keeps or replaces: the correction would not say what became of
   * it.
   */
  private static assertEachLineStoodForOnce(
    revised: readonly RevisedComponentLine[],
  ): void {
    const claimedComponent = Product.firstRepeated(
      revised.filter((line) => line.standsFor() !== null),
      (line) => line.standsFor() as Identity,
    );
    if (claimedComponent !== undefined) {
      throw ProductCompositionEntryClaimedTwice.forComponent(
        (claimedComponent.standsFor() as Identity).asString(),
      );
    }
    for (const component of revised) {
      const claimedMaterial = Product.firstRepeated(
        component.materials().filter((line) => line.standsFor() !== null),
        (line) => line.standsFor() as Identity,
      );
      if (claimedMaterial !== undefined) {
        throw ProductCompositionEntryClaimedTwice.forMaterial(
          (claimedMaterial.standsFor() as Identity).asString(),
        );
      }
    }
  }

  private static assertNoDuplicateEntry(
    components: readonly ProductComponentLine[],
  ): void {
    const duplicateComponent = Product.firstRepeated(components, (line) =>
      line.componentId(),
    );
    if (duplicateComponent !== undefined) {
      throw ProductCompositionDuplicateEntry.forComponent(
        duplicateComponent.name(),
      );
    }
    for (const component of components) {
      const duplicateMaterial = Product.firstRepeated(
        component.materials(),
        (line) => line.materialId(),
      );
      if (duplicateMaterial !== undefined) {
        throw ProductCompositionDuplicateEntry.forMaterial(
          component.name(),
          duplicateMaterial.name(),
        );
      }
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

  private ownCode(): TreeNodeCode {
    if (this._code === null) {
      throw new Error(
        `Product ${this.id.asString()} has not been carried over into the product tree yet`,
      );
    }
    return this._code;
  }

  private assertSitsAtEndOf(location: TreePath): void {
    if (!Product.sameFolder(location.folderId(), this._location.folderId)) {
      throw new Error(
        `Product ${this.id.asString()} does not sit in the folder that path leads to`,
      );
    }
  }

  private static locationAt(
    location: TreePath,
    name: ProductName,
    code: TreeNodeCode,
  ): StoredProductLocation & { readonly fullCode: string } {
    return {
      folderId: location.folderId(),
      fullName: location.fullNameOf(name.asString()),
      fullCode: location.fullCodeOf(code.asString()),
    };
  }

  private static sameFolder(
    left: Identity | null,
    right: Identity | null,
  ): boolean {
    return left === null || right === null
      ? left === right
      : left.equals(right);
  }

  private static namesOf(components: readonly ProductComponentLine[]) {
    return components.map((component) => component.name());
  }

  private static componentIdsOf(components: readonly ProductComponentLine[]) {
    return components.map((component) => component.componentId().asString());
  }

  private static sameLine(
    left: ProductComponentLine,
    right: ProductComponentLine,
  ): boolean {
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

  private static snapshotOf(
    components: ProductComponentLine[],
  ): ProductComponentSnapshot[] {
    return components.map((component) => ({
      name: component.name(),
      materials: component
        .materials()
        .map((material) => ({ name: material.name() })),
    }));
  }

  private static assertHasAtLeastOneComponent(
    components: ProductComponentLine[],
  ): void {
    if (components.length === 0) {
      throw new Error('A product must have at least one component');
    }
  }
}
