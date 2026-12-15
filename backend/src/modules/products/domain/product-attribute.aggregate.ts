import { AggregateRoot, EntityNotFound, Identity } from '@framework/domain';

import { ProductAttributeDeleted } from './events/product-attribute-deleted.event';
import { ProductAttributeRegistered } from './events/product-attribute-registered.event';
import { ProductAttributeRenamed } from './events/product-attribute-renamed.event';
import { ProductAttributeValueAdded } from './events/product-attribute-value-added.event';
import { ProductAttributeValueRemoved } from './events/product-attribute-value-removed.event';
import { ProductAttributeValueRenamed } from './events/product-attribute-value-renamed.event';
import { ProductAttributeValueNameTaken } from './exceptions/product-attribute-value-name-taken.exception';
import { NamedAttribute } from './value/classification-names';
import { TreeNodeName } from './value/tree-node-name.vo';

/** One value of an attribute («مس» of «جنس هادی»). */
export interface ProductAttributeValue {
  readonly id: Identity;
  readonly name: TreeNodeName;
}

/**
 * Something products are told apart by («جنس هادی») and the values it can
 * take, shared by every family using it. The values' names are unique within
 * it; the attribute's own name is unique among attributes, which is the
 * handlers' to check. What uses a value — a family, a product — is another
 * aggregate, so refusing a change of a used one is the handlers' too.
 */
export class ProductAttribute extends AggregateRoot {
  private constructor(
    id: Identity,
    private _name: TreeNodeName,
    private _values: readonly ProductAttributeValue[],
  ) {
    super(id);
  }

  public static register(name: TreeNodeName): ProductAttribute {
    const attribute = new ProductAttribute(Identity.new(), name, []);
    attribute.recordThat(
      new ProductAttributeRegistered(attribute.id.asString(), name.asString()),
    );
    return attribute;
  }

  /** Rehydrates an attribute from storage; records no event. */
  public static fromPersistence(
    id: Identity,
    name: TreeNodeName,
    values: readonly ProductAttributeValue[],
  ): ProductAttribute {
    return new ProductAttribute(id, name, [...values]);
  }

  public rename(name: TreeNodeName): void {
    const previousName = this._name;
    if (name.equals(previousName)) {
      return;
    }
    this._name = name;
    this.recordThat(
      new ProductAttributeRenamed(
        this.id.asString(),
        previousName.asString(),
        name.asString(),
      ),
    );
  }

  public addValue(valueId: Identity, name: TreeNodeName): void {
    this.assertValueNameFree(name);
    this._values = [...this._values, { id: valueId, name }];
    this.recordThat(
      new ProductAttributeValueAdded(
        this.id.asString(),
        this._name.asString(),
        name.asString(),
      ),
    );
  }

  /** Its own name again is no change. */
  public renameValue(valueId: Identity, name: TreeNodeName): void {
    const value = this.valueWithId(valueId);
    if (name.equals(value.name)) {
      return;
    }
    this.assertValueNameFree(name, valueId);
    this._values = this._values.map((each) =>
      each.id.equals(valueId) ? { id: each.id, name } : each,
    );
    this.recordThat(
      new ProductAttributeValueRenamed(
        this.id.asString(),
        this._name.asString(),
        value.name.asString(),
        name.asString(),
      ),
    );
  }

  public removeValue(valueId: Identity): void {
    const value = this.valueWithId(valueId);
    this._values = this._values.filter((each) => !each.id.equals(valueId));
    this.recordThat(
      new ProductAttributeValueRemoved(
        this.id.asString(),
        this._name.asString(),
        value.name.asString(),
      ),
    );
  }

  /** Records the deletion; the repository removes the row. */
  public delete(): void {
    this.recordThat(
      new ProductAttributeDeleted(
        this.id.asString(),
        this._name.asString(),
        this._values.map(({ name }) => name.asString()),
      ),
    );
  }

  /**
   * Refuses, as `ProductAttributeValueNameTaken`, a name another value of it
   * has — other than `valueId`, when the name is for that one.
   */
  public assertValueNameFree(name: TreeNodeName, valueId?: Identity): void {
    const taken = this._values.some(
      (each) =>
        each.name.equals(name) &&
        (valueId === undefined || !each.id.equals(valueId)),
    );
    if (taken) {
      throw ProductAttributeValueNameTaken.of(name.asString());
    }
  }

  /** The value with this id, or `EntityNotFound`. */
  public valueWithId(valueId: Identity): ProductAttributeValue {
    const value = this._values.find((each) => each.id.equals(valueId));
    if (value === undefined) {
      throw EntityNotFound.withId(valueId);
    }
    return value;
  }

  public name(): TreeNodeName {
    return this._name;
  }

  public values(): readonly ProductAttributeValue[] {
    return this._values;
  }

  public asNamed(): NamedAttribute {
    return {
      id: this.id.asString(),
      name: this._name.asString(),
      values: this._values.map(({ id, name }) => ({
        id: id.asString(),
        name: name.asString(),
      })),
    };
  }
}
