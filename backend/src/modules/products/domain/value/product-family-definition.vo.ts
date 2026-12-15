import { ValueObject } from '@framework/domain';

import { ClassificationInputInvalid } from '../exceptions/classification-input-invalid.exception';
import { ProductAttributeValueMissing } from '../exceptions/product-attribute-value-missing.exception';
import { ProductAttributeValueNotAllowed } from '../exceptions/product-attribute-value-not-allowed.exception';
import { ProductFamilyStructureIncomplete } from '../exceptions/product-family-structure-incomplete.exception';
import { AllowedValue, AllowedValues } from './allowed-values.vo';
import { ClassificationNames } from './classification-names';
import { ProductClassification } from './product-classification.vo';
import { TreeNodeName } from './tree-node-name.vo';

/** What an edit of a family gives anew; what is absent stays. */
export interface ProductFamilyEdit {
  readonly name?: TreeNodeName;
  readonly treeOrder?: readonly string[];
  readonly nameOrder?: readonly string[];
}

/**
 * Everything a product family says: its name, its attributes in tree order
 * and in name order, and the values it allows. Immutable, so a change can be
 * worked out — what it does to every product — before the family takes it.
 */
export class ProductFamilyDefinition extends ValueObject {
  static readonly NAME_SEPARATOR = ' ';
  static readonly BRANCH_SEPARATOR = ' › ';
  /** How many branches leading nowhere a refusal names. */
  static readonly DEAD_ENDS_NAMED = 10;

  private constructor(
    private readonly familyName: TreeNodeName,
    private readonly naming: readonly string[],
    private readonly allowed: AllowedValues,
  ) {
    super();
  }

  /**
   * A family with no value allowed yet. `ClassificationInputInvalid` when an
   * attribute is named twice, or the name order isn't the same attributes.
   */
  static withoutValues(
    name: TreeNodeName,
    attributeIds: readonly string[],
    nameOrder: readonly string[] = attributeIds,
  ): ProductFamilyDefinition {
    ProductFamilyDefinition.assertDistinct('attributeIds', attributeIds);
    ProductFamilyDefinition.assertSame('nameOrder', nameOrder, attributeIds);
    return new ProductFamilyDefinition(
      name,
      [...nameOrder],
      AllowedValues.none(attributeIds),
    );
  }

  /** As it is stored. */
  static of(
    name: TreeNodeName,
    nameOrder: readonly string[],
    allowed: AllowedValues,
  ): ProductFamilyDefinition {
    return new ProductFamilyDefinition(name, [...nameOrder], allowed);
  }

  public name(): TreeNodeName {
    return this.familyName;
  }

  public treeOrder(): string[] {
    return this.allowed.order();
  }

  public nameOrder(): string[] {
    return [...this.naming];
  }

  public allowedValues(): AllowedValues {
    return this.allowed;
  }

  public hasAttribute(attributeId: string): boolean {
    return this.naming.includes(attributeId);
  }

  /**
   * Refuses the first attribute, in tree order, the product has no value for
   * (`ProductAttributeValueMissing`) or one its branch doesn't allow
   * (`ProductAttributeValueNotAllowed`).
   */
  public assertAllows(
    product: ProductClassification,
    names: ClassificationNames,
  ): void {
    const branch: string[] = [];
    for (const attributeId of this.treeOrder()) {
      const valueId = product.valueOf(attributeId);
      if (valueId === undefined) {
        throw ProductAttributeValueMissing.of(names.attribute(attributeId));
      }
      this.assertAllowedIn(branch, attributeId, valueId, names);
      branch.push(valueId);
    }
    if (product.values().length !== branch.length) {
      throw ClassificationInputInvalid.on(
        'values',
        'Values are given for more than the attributes of the family',
      );
    }
  }

  /**
   * The first of a product's values, in tree order, its branch doesn't allow;
   * `null` when each is.
   */
  public firstNotAllowed(product: ProductClassification): string | null {
    const branch = this.branchOf(product);
    return (
      branch.find(
        (valueId, position) =>
          !this.isAllowedIn(branch.slice(0, position), valueId),
      ) ?? null
    );
  }

  /** The product's value ids, in tree order: its folders below the family's. */
  public branchOf(product: ProductClassification): string[] {
    return this.treeOrder().map((attributeId) => {
      const valueId = product.valueOf(attributeId);
      if (valueId === undefined) {
        throw new Error(`The product has no value for ${attributeId}`);
      }
      return valueId;
    });
  }

  /**
   * The family's name, then the values its branch shows, in name order, joined
   * by a space. No word is dropped for being repeated.
   */
  public automaticNameOf(
    product: ProductClassification,
    names: ClassificationNames,
  ): string {
    const branch = this.branchOf(product);
    const shown = new Set(
      branch.filter((valueId, position) =>
        this.allowed
          .allowedIn(branch.slice(0, position))
          .some((value) => value.valueId === valueId && value.showInName),
      ),
    );
    return [
      this.familyName.asString(),
      ...this.naming
        .map((attributeId) => product.valueOf(attributeId) as string)
        .filter((valueId) => shown.has(valueId))
        .map((valueId) => names.value(valueId)),
    ].join(ProductFamilyDefinition.NAME_SEPARATOR);
  }

  /**
   * `ClassificationInputInvalid` for an order that isn't the family's
   * attributes. A family with lists for single branches gets another tree
   * order only once every branch reaches the last attribute
   * (`ProductFamilyStructureIncomplete`).
   */
  public edited(
    edit: ProductFamilyEdit,
    names: ClassificationNames,
  ): ProductFamilyDefinition {
    const attributes = this.treeOrder();
    const { name, treeOrder = attributes, nameOrder = this.naming } = edit;
    ProductFamilyDefinition.assertSame('treeOrder', treeOrder, attributes);
    ProductFamilyDefinition.assertSame('nameOrder', nameOrder, attributes);
    if (treeOrder.some((id, position) => id !== attributes[position])) {
      this.assertReorderable(names);
    }
    return new ProductFamilyDefinition(
      name ?? this.familyName,
      [...nameOrder],
      this.allowed.reordered(treeOrder),
    );
  }

  /**
   * Replaces the list of `branch` (`null`: all branches); no `values` drops
   * the branch's own. The branch must lead to the attribute through allowed
   * values. The first attribute has no branches: an empty one is `null`.
   */
  public withAllowedValues(
    attributeId: string,
    branch: readonly string[] | null,
    values: readonly AllowedValue[] | null,
    names: ClassificationNames,
  ): ProductFamilyDefinition {
    this.assertHas(attributeId);
    if (values !== null) {
      this.assertValuesOf(attributeId, values, names);
    }
    const own = branch?.length === 0 ? null : branch;
    if (own !== null) {
      this.assertLeadsTo(attributeId, own, names);
    }
    return this.withAllowed(this.allowed.withList(attributeId, own, values));
  }

  /**
   * Adds an attribute at `position` in the tree, last in the name. Without
   * values it can't go before an attribute with lists for single branches: no
   * branch would reach them.
   */
  public withAttribute(
    attributeId: string,
    position: number,
    values: readonly AllowedValue[],
    names: ClassificationNames,
  ): ProductFamilyDefinition {
    if (this.hasAttribute(attributeId)) {
      throw ClassificationInputInvalid.on(
        'attributeId',
        'The family already has this attribute',
      );
    }
    if (
      !Number.isInteger(position) ||
      position < 0 ||
      position > this.naming.length
    ) {
      throw ClassificationInputInvalid.on(
        'position',
        `The position must be 0 to ${this.naming.length}`,
      );
    }
    this.assertValuesOf(attributeId, values, names);
    if (values.length === 0 && this.allowed.hasBranchListsFrom(position)) {
      throw ClassificationInputInvalid.on(
        'values',
        'An attribute before one with lists of single branches needs values',
      );
    }
    return new ProductFamilyDefinition(
      this.familyName,
      [...this.naming, attributeId],
      this.allowed.withAttribute(attributeId, position, values),
    );
  }

  public withoutAttribute(attributeId: string): ProductFamilyDefinition {
    this.assertHas(attributeId);
    return new ProductFamilyDefinition(
      this.familyName,
      this.naming.filter((id) => id !== attributeId),
      this.allowed.withoutAttribute(attributeId),
    );
  }

  public withoutValue(valueId: string): ProductFamilyDefinition {
    return this.withAllowed(this.allowed.withoutValue(valueId));
  }

  private withAllowed(allowed: AllowedValues): ProductFamilyDefinition {
    return new ProductFamilyDefinition(this.familyName, this.naming, allowed);
  }

  private assertHas(attributeId: string): void {
    if (!this.hasAttribute(attributeId)) {
      throw ClassificationInputInvalid.on(
        'attributeId',
        'The family does not have this attribute',
      );
    }
  }

  private assertReorderable(names: ClassificationNames): void {
    if (!this.allowed.hasBranchListsFrom(0)) {
      return;
    }
    const deadEnds = this.allowed.deadEnds(
      ProductFamilyDefinition.DEAD_ENDS_NAMED,
    );
    if (deadEnds.length > 0) {
      throw ProductFamilyStructureIncomplete.at(
        deadEnds.map((branch) =>
          branch
            .map((valueId) => names.value(valueId))
            .join(ProductFamilyDefinition.BRANCH_SEPARATOR),
        ),
      );
    }
  }

  private isAllowedIn(branch: readonly string[], valueId: string): boolean {
    return this.allowed
      .allowedIn(branch)
      .some((value) => value.valueId === valueId);
  }

  private assertAllowedIn(
    branch: readonly string[],
    attributeId: string,
    valueId: string,
    names: ClassificationNames,
  ): void {
    if (!this.isAllowedIn(branch, valueId)) {
      throw ProductAttributeValueNotAllowed.of(
        names.attribute(attributeId),
        names.value(valueId),
      );
    }
  }

  /** A branch names an allowed value for each attribute before, and no more. */
  private assertLeadsTo(
    attributeId: string,
    branch: readonly string[],
    names: ClassificationNames,
  ): void {
    const before = this.treeOrder().slice(
      0,
      this.treeOrder().indexOf(attributeId),
    );
    if (branch.length > before.length) {
      throw ClassificationInputInvalid.on(
        'branch',
        'The branch is longer than the attributes before this one',
      );
    }
    for (const [position, each] of before.entries()) {
      const valueId = branch.at(position);
      if (valueId === undefined) {
        throw ProductAttributeValueMissing.of(names.attribute(each));
      }
      this.assertAllowedIn(branch.slice(0, position), each, valueId, names);
    }
  }

  private assertValuesOf(
    attributeId: string,
    values: readonly AllowedValue[],
    names: ClassificationNames,
  ): void {
    const ids = values.map(({ valueId }) => valueId);
    ProductFamilyDefinition.assertDistinct('values', ids);
    for (const valueId of ids) {
      names.assertHasValue(attributeId, valueId);
    }
  }

  private static assertDistinct(field: string, ids: readonly string[]): void {
    if (new Set(ids).size !== ids.length) {
      throw ClassificationInputInvalid.on(field, 'Each may be given only once');
    }
  }

  private static assertSame(
    field: string,
    given: readonly string[],
    expected: readonly string[],
  ): void {
    ProductFamilyDefinition.assertDistinct(field, given);
    if (
      given.length !== expected.length ||
      given.some((id) => !expected.includes(id))
    ) {
      throw ClassificationInputInvalid.on(
        field,
        'The order must name every attribute of the family, and no other',
      );
    }
  }
}
