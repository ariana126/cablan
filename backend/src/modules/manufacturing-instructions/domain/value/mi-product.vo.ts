import { Identity, ValueObject } from '@framework/domain';

/**
 * The product an MI is the recipe of, as the MI snapshots it (ADR 0004): its
 * id and its full name and full code as they stood when the MI was
 * registered, or last re-pointed or corrected. The code is `null` only for a
 * product not yet carried over into the product tree.
 */
export class MiProduct extends ValueObject {
  private constructor(
    private readonly _productId: Identity,
    private readonly _name: string,
    private readonly _code: string | null,
  ) {
    super();
  }

  static of(productId: Identity, name: string, code: string | null): MiProduct {
    return new MiProduct(productId, name, code);
  }

  public productId(): Identity {
    return this._productId;
  }

  /** The product's full name. */
  public name(): string {
    return this._name;
  }

  /** The product's full code. */
  public code(): string | null {
    return this._code;
  }
}
