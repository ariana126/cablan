import { AggregateRoot, Identity } from '@framework/domain';

import {
  AllowedListSnapshot,
  AllowedValueSnapshot,
  ProductFamilyAllowedValuesChanged,
} from './events/product-family-allowed-values-changed.event';
import { ProductFamilyAttributeAdded } from './events/product-family-attribute-added.event';
import { ProductFamilyAttributeRemoved } from './events/product-family-attribute-removed.event';
import { ProductFamilyDeleted } from './events/product-family-deleted.event';
import {
  ProductFamilyEdited,
  ProductFamilyOutline,
} from './events/product-family-edited.event';
import { ProductFamilyRegistered } from './events/product-family-registered.event';
import {
  AllowedValue,
  AllowedValueList,
  AllowedValues,
} from './value/allowed-values.vo';
import { ClassificationNames } from './value/classification-names';
import {
  ProductFamilyDefinition,
  ProductFamilyEdit,
} from './value/product-family-definition.vo';
import { TreeNodeName } from './value/tree-node-name.vo';

/**
 * A product family («کابل شبکه»): what it says is its
 * `ProductFamilyDefinition`, this the record whose changes are told. What a
 * change does to the family's products — other aggregates — is worked out
 * before it is made, by the handlers (`ProductStructureChanges`); so is
 * whether its name is free.
 */
export class ProductFamily extends AggregateRoot {
  private constructor(
    id: Identity,
    private _definition: ProductFamilyDefinition,
  ) {
    super(id);
  }

  /** A family of `attributeIds`, in tree order, with no value allowed yet. */
  public static register(
    name: TreeNodeName,
    attributeIds: readonly string[],
    nameOrder: readonly string[] | undefined,
    names: ClassificationNames,
  ): ProductFamily {
    const family = new ProductFamily(
      Identity.new(),
      ProductFamilyDefinition.withoutValues(name, attributeIds, nameOrder),
    );
    const outline = family.outline(names);
    family.recordThat(
      new ProductFamilyRegistered(
        family.id.asString(),
        outline.name,
        outline.treeOrder,
        outline.nameOrder,
      ),
    );
    return family;
  }

  /** Rehydrates a family from storage; records no event. */
  public static fromPersistence(
    id: Identity,
    definition: ProductFamilyDefinition,
  ): ProductFamily {
    return new ProductFamily(id, definition);
  }

  public definition(): ProductFamilyDefinition {
    return this._definition;
  }

  /** Changes its name and/or orders, recorded as one edit; no change records none. */
  public edit(edit: ProductFamilyEdit, names: ClassificationNames): void {
    const previous = this.outline(names);
    this._definition = this._definition.edited(edit, names);
    const next = this.outline(names);
    if (JSON.stringify(previous) !== JSON.stringify(next)) {
      this.recordThat(
        new ProductFamilyEdited(this.id.asString(), previous, next),
      );
    }
  }

  /** See `ProductFamilyDefinition.withAllowedValues`. */
  public allowValues(
    attributeId: string,
    branch: readonly string[] | null,
    values: readonly AllowedValue[] | null,
    names: ClassificationNames,
  ): void {
    const own = branch?.length === 0 ? null : branch;
    const before = this._definition.allowedValues();
    const previous = this.listOf(attributeId, own, names);
    this._definition = this._definition.withAllowedValues(
      attributeId,
      own,
      values,
      names,
    );
    const next = this.listOf(attributeId, own, names);
    if (JSON.stringify(previous) !== JSON.stringify(next)) {
      this.recordThat(
        new ProductFamilyAllowedValuesChanged(
          this.id.asString(),
          names.attribute(attributeId),
          own?.map((valueId) => names.value(valueId)) ?? null,
          previous,
          next,
          this.droppedSince(before, attributeId, own, names),
        ),
      );
    }
  }

  /** See `ProductFamilyDefinition.withAttribute`. */
  public addAttribute(
    attributeId: string,
    position: number,
    values: readonly AllowedValue[],
    names: ClassificationNames,
  ): void {
    const previous = this.outline(names);
    this._definition = this._definition.withAttribute(
      attributeId,
      position,
      values,
      names,
    );
    this.recordThat(
      new ProductFamilyAttributeAdded(
        this.id.asString(),
        names.attribute(attributeId),
        previous.treeOrder,
        this.outline(names).treeOrder,
      ),
    );
  }

  public removeAttribute(
    attributeId: string,
    names: ClassificationNames,
  ): void {
    const previous = this.outline(names);
    this._definition = this._definition.withoutAttribute(attributeId);
    this.recordThat(
      new ProductFamilyAttributeRemoved(
        this.id.asString(),
        names.attribute(attributeId),
        previous.treeOrder,
        this.outline(names).treeOrder,
      ),
    );
  }

  /** Drops a value its attribute no longer has; the attribute tells of it. */
  public forgetValue(valueId: string): void {
    this._definition = this._definition.withoutValue(valueId);
  }

  /** Records the deletion; the repository removes the row. */
  public delete(names: ClassificationNames): void {
    const { name, treeOrder } = this.outline(names);
    this.recordThat(
      new ProductFamilyDeleted(this.id.asString(), name, treeOrder),
    );
  }

  private outline(names: ClassificationNames): ProductFamilyOutline {
    const named = (attributeIds: readonly string[]) =>
      attributeIds.map((attributeId) => names.attribute(attributeId));
    return {
      name: this._definition.name().asString(),
      treeOrder: named(this._definition.treeOrder()),
      nameOrder: named(this._definition.nameOrder()),
    };
  }

  /** The very list of `branch`, `null` where it has none of its own. */
  private listOf(
    attributeId: string,
    branch: readonly string[] | null,
    names: ClassificationNames,
  ): AllowedValueSnapshot[] | null {
    const list = this._definition
      .allowedValues()
      .lists()
      .find((each) => ProductFamily.isListOf(each, attributeId, branch));
    return list === undefined
      ? null
      : ProductFamily.snapshotOf(list.values, names);
  }

  /** The branch lists gone since `before`, other than the one changed itself. */
  private droppedSince(
    before: AllowedValues,
    attributeId: string,
    branch: readonly string[] | null,
    names: ClassificationNames,
  ): AllowedListSnapshot[] {
    const left = this._definition.allowedValues().lists();
    return before.lists().flatMap((list) =>
      list.branch === null ||
      ProductFamily.isListOf(list, attributeId, branch) ||
      left.some((each) =>
        ProductFamily.isListOf(each, list.attributeId, list.branch),
      )
        ? []
        : [
            {
              attributeName: names.attribute(list.attributeId),
              branch: list.branch.map((valueId) => names.value(valueId)),
              values: ProductFamily.snapshotOf(list.values, names),
            },
          ],
    );
  }

  private static isListOf(
    list: AllowedValueList,
    attributeId: string,
    branch: readonly string[] | null,
  ): boolean {
    return (
      list.attributeId === attributeId &&
      JSON.stringify(list.branch) === JSON.stringify(branch)
    );
  }

  private static snapshotOf(
    values: readonly AllowedValue[],
    names: ClassificationNames,
  ): AllowedValueSnapshot[] {
    return values.map(({ valueId, showInName }) => ({
      name: names.value(valueId),
      showInName,
    }));
  }
}
