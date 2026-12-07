export class StandardBomDetailMaterialItem {
  constructor(
    public readonly materialId: string,
    public readonly name: string,
    public readonly weight: number,
  ) {}
}

export class StandardBomDetailComponentItem {
  constructor(
    public readonly componentId: string,
    public readonly name: string,
    public readonly materials: StandardBomDetailMaterialItem[],
  ) {}
}

/** A standard BOM's weighed composition, in its MI's order, and its total weight per metre. */
export class StandardBomDetail {
  constructor(
    public readonly standardBomId: string,
    public readonly manufacturingInstructionId: string,
    public readonly components: StandardBomDetailComponentItem[],
    public readonly totalWeight: number,
  ) {}
}
