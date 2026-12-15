import { DomainException } from '@framework/domain';

// A value the family doesn't allow in the branch the values before it make. A
// 400 `product-attribute-value-not-allowed`.
export class ProductAttributeValueNotAllowed extends DomainException {
  private constructor(
    public readonly attributeName: string,
    public readonly valueName: string,
  ) {
    super(
      `"${valueName}" is not allowed for "${attributeName}" in this branch`,
    );
  }

  static of(
    attributeName: string,
    valueName: string,
  ): ProductAttributeValueNotAllowed {
    return new ProductAttributeValueNotAllowed(attributeName, valueName);
  }
}
