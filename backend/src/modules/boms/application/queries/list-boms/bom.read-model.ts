import { Bom } from '@boms/domain/bom.aggregate';

// `weight` is `null` for a line never weighed (issue #136).
export class BomMaterialItem {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly weight: number | null,
  ) {}
}

export class BomComponentItem {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly materials: BomMaterialItem[],
  ) {}
}

// Shared by `RegisterBomHandler` (built from the just-registered aggregate)
// and `ListBomsHandler` (built from every stored aggregate) — one read model
// for both, since both hand the client the same shape. `standardBomId` is
// its pin (ADR 0011): `null` while its MI has no standard BOM.
export class BomReadModel {
  constructor(
    public readonly id: string,
    public readonly standardBomId: string | null,
    public readonly orderNumber: string,
    public readonly trackingNumber: string,
    public readonly description: string | undefined,
    public readonly components: BomComponentItem[],
    // The sample's length in centimetres (issue #143); null for a daily BOM
    // registered before it was asked.
    public readonly sampleLength: number | null,
    // The MI it is made by and its MI code.
    public readonly manufacturingInstructionId: string,
    public readonly miCode: string,
  ) {}

  static fromDomain(bom: Bom): BomReadModel {
    return new BomReadModel(
      bom.id.asString(),
      bom.standardBomId()?.asString() ?? null,
      bom.orderNumber().asString(),
      bom.trackingNumber().asString(),
      bom.description(),
      bom.components().map(
        (component) =>
          new BomComponentItem(
            component.componentId().asString(),
            component.name(),
            component
              .materials()
              .map(
                (material) =>
                  new BomMaterialItem(
                    material.materialId().asString(),
                    material.name(),
                    material.grams(),
                  ),
              ),
          ),
      ),
      bom.sampleLength()?.centimetres() ?? null,
      bom.manufacturingInstructionId().asString(),
      bom.miCode(),
    );
  }
}
