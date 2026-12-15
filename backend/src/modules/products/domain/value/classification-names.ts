import { EntityNotFound, Identity } from '@framework/domain';

/** An attribute and its values, by id and name. */
export interface NamedAttribute {
  readonly id: string;
  readonly name: string;
  readonly values: readonly { readonly id: string; readonly name: string }[];
}

/**
 * What the attributes and values families refer to by id are called, at one
 * moment. Families hold ids only; whatever spells them out — a full name, a
 * folder, a refusal, an event — is given this.
 */
export class ClassificationNames {
  private constructor(
    private readonly attributeNames: ReadonlyMap<string, string>,
    private readonly values: ReadonlyMap<
      string,
      { readonly name: string; readonly attributeId: string }
    >,
  ) {}

  static of(attributes: readonly NamedAttribute[]): ClassificationNames {
    return new ClassificationNames(
      new Map(attributes.map(({ id, name }) => [id, name])),
      new Map(
        attributes.flatMap(({ id: attributeId, values }) =>
          values.map(({ id, name }) => [id, { name, attributeId }] as const),
        ),
      ),
    );
  }

  public knowsAttribute(attributeId: string): boolean {
    return this.attributeNames.has(attributeId);
  }

  /** `EntityNotFound` for an unknown one, as for a value. */
  public attribute(attributeId: string): string {
    const name = this.attributeNames.get(attributeId);
    if (name === undefined) {
      throw EntityNotFound.withId(Identity.fromString(attributeId));
    }
    return name;
  }

  public value(valueId: string): string {
    const value = this.values.get(valueId);
    if (value === undefined) {
      throw EntityNotFound.withId(Identity.fromString(valueId));
    }
    return value.name;
  }

  /** Refuses, as `EntityNotFound`, a value that isn't the attribute's. */
  public assertHasValue(attributeId: string, valueId: string): void {
    if (this.values.get(valueId)?.attributeId !== attributeId) {
      throw EntityNotFound.withId(Identity.fromString(valueId));
    }
  }

  /** The same names once a value is renamed. */
  public withValueNamed(valueId: string, name: string): ClassificationNames {
    const value = this.values.get(valueId);
    return value === undefined
      ? this
      : new ClassificationNames(
          this.attributeNames,
          new Map(this.values).set(valueId, { ...value, name }),
        );
  }
}
