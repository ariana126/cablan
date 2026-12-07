import { ApplicationException } from '@framework/application';

// Thrown when an MI is registered, or re-pointed, for a product that does not
// exist — a 400 `manufacturing-instruction-product-not-found`: the request
// body's own `productId` is wrong (products' own `EntityNotFound` would read
// as a 404 of this route).
export class ManufacturingInstructionProductNotFound extends ApplicationException {
  private constructor(
    message: string,
    public readonly productId: string,
  ) {
    super(message);
  }

  public static withId(
    productId: string,
  ): ManufacturingInstructionProductNotFound {
    return new ManufacturingInstructionProductNotFound(
      `No product with id ${productId} exists`,
      productId,
    );
  }
}
