// An order as every order read answers it (issue #101's pinned contract):
// its MI codes in assignment order, each with its MI (ADR 0011) and product,
// and how many daily BOMs are registered for it.
export interface OrderMiCodeItem {
  readonly manufacturingInstructionId: string;
  readonly miCode: string;
  readonly productId: string;
  /** The product's full name (the product tree). */
  readonly productName: string;
  /** Its full code — `null` only before the product tree's carry-over. */
  readonly productCode: string | null;
}

export interface OrderReadModel {
  readonly id: string;
  readonly orderNumber: string;
  readonly miCodes: readonly OrderMiCodeItem[];
  readonly dailyBomCount: number;
}

export interface OrderList {
  readonly items: readonly OrderReadModel[];
}
