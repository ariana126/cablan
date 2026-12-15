import { Identity, ValueObject } from '@framework/domain';

/** The value chosen for one attribute, by ids. */
export interface ChosenValue {
  readonly attributeId: string;
  readonly valueId: string;
}

/**
 * What a product is: its family, and the value chosen for each of the
 * family's attributes — whatever their order, which is the family's.
 */
export class ProductClassification extends ValueObject {
  private constructor(
    private readonly family: string,
    private readonly chosen: readonly ChosenValue[],
  ) {
    super();
  }

  static of(
    familyId: Identity,
    chosen: readonly ChosenValue[],
  ): ProductClassification {
    return new ProductClassification(
      familyId.asString(),
      chosen.map(({ attributeId, valueId }) => ({ attributeId, valueId })),
    );
  }

  public familyId(): Identity {
    return Identity.fromString(this.family);
  }

  public values(): readonly ChosenValue[] {
    return this.chosen;
  }

  public valueOf(attributeId: string): string | undefined {
    return this.chosen.find((each) => each.attributeId === attributeId)
      ?.valueId;
  }

  /** The same, with a value for an attribute its family took since. */
  public with(value: ChosenValue): ProductClassification {
    return new ProductClassification(this.family, [...this.chosen, value]);
  }
}
