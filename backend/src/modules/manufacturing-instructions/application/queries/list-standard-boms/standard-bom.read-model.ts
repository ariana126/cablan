export class StandardBomMaterialItem {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly weight: number,
  ) {}
}

export class StandardBomComponentItem {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly materials: StandardBomMaterialItem[],
  ) {}
}

/**
 * A standard BOM as the client reads it (ADR 0011): its MI's code, standard
 * length and product read through its MI, its weighed composition — the
 * MI's lines, each with its weight — its registration instant, and whether
 * it is its MI's current standard BOM («جاری», `isCurrent`), which is never
 * its sales flag «فعال» (`active`).
 */
export class StandardBomReadModel {
  constructor(
    public readonly id: string,
    public readonly miCode: string,
    public readonly standardLength: number,
    public readonly active: boolean,
    public readonly description: string | undefined,
    public readonly productId: string,
    public readonly productName: string,
    public readonly components: StandardBomComponentItem[],
    /** The product's full code — `null` only before the product tree's carry-over. */
    public readonly productCode: string | null,
    public readonly manufacturingInstructionId: string,
    /** ISO 8601. */
    public readonly registeredAt: string,
    public readonly isCurrent: boolean,
  ) {}
}
