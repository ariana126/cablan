export class MiMaterialItem {
  constructor(
    public readonly materialId: string,
    public readonly name: string,
  ) {}
}

export class MiComponentItem {
  constructor(
    public readonly componentId: string,
    public readonly name: string,
    public readonly materials: MiMaterialItem[],
  ) {}
}

/**
 * An MI as every client reads it (ADR 0011) — the MI page, and `boms`
 * through `GetManufacturingInstructionByMiCodeQuery`. Its composition in its
 * stored order; `currentStandardBomId` is the newest registered standard
 * BOM's (`StandardBomRegistrationOrder`), `null` while it has none.
 */
export class ManufacturingInstructionReadModel {
  constructor(
    public readonly id: string,
    public readonly miCode: string,
    public readonly standardLength: number,
    public readonly productId: string,
    /** The product's full name. */
    public readonly productName: string,
    /** The product's full code — `null` only before the product tree. */
    public readonly productCode: string | null,
    public readonly components: MiComponentItem[],
    public readonly standardBomCount: number,
    public readonly currentStandardBomId: string | null,
    /** ISO 8601. */
    public readonly createdAt: string,
    /** ISO 8601. */
    public readonly updatedAt: string,
  ) {}
}

export class ManufacturingInstructionList {
  constructor(public readonly items: ManufacturingInstructionReadModel[]) {}
}
