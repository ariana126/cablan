import { Identity, ValueObject } from '@framework/domain';

/**
 * One MI code assigned to an order («تخصیص کد MI»): the MI it names (ADR
 * 0011), and a snapshot of its MI code and its product's id and name, taken
 * when it was assigned (ADR 0004) — so the orders list reads without a live
 * join into `manufacturing-instructions`, and a daily BOM's MI-code change
 * can be held to the same product. The MI's id is what identifies it: an
 * order holds an MI at most once.
 */
export class OrderMiCode extends ValueObject {
  private constructor(
    private readonly _manufacturingInstructionId: Identity,
    private readonly _miCode: string,
    private readonly _productId: Identity,
    private readonly _productName: string,
    private readonly _productCode: string | null,
  ) {
    super();
  }

  static of(
    manufacturingInstructionId: Identity,
    miCode: string,
    productId: Identity,
    productName: string,
    productCode: string | null,
  ): OrderMiCode {
    return new OrderMiCode(
      manufacturingInstructionId,
      miCode,
      productId,
      productName,
      productCode,
    );
  }

  public manufacturingInstructionId(): Identity {
    return this._manufacturingInstructionId;
  }

  public miCode(): string {
    return this._miCode;
  }

  public productId(): Identity {
    return this._productId;
  }

  /** The product's full name (the product tree). */
  public productName(): string {
    return this._productName;
  }

  /** Its full code — `null` only before the tree's carry-over. */
  public productCode(): string | null {
    return this._productCode;
  }

  public isOfMi(manufacturingInstructionId: Identity): boolean {
    return this._manufacturingInstructionId.equals(manufacturingInstructionId);
  }
}
