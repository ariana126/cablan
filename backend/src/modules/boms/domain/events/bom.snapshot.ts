// Plain-data snapshots of a daily BOM, as carried by its domain events — so a
// subscriber (e.g. audit-logging) can show what was registered, replaced or
// removed without reaching into this module's value objects.
export interface BomMaterialSnapshot {
  readonly name: string;
  /** `null` for a line never weighed (issue #136). */
  readonly weightInGrams: number | null;
}

export interface BomComponentSnapshot {
  readonly name: string;
  readonly materials: readonly BomMaterialSnapshot[];
}

export interface BomSnapshot {
  readonly manufacturingInstructionId: string;
  /** The standard BOM it is pinned to; `null` while its MI has none. */
  readonly standardBomId: string | null;
  readonly miCode: string;
  readonly productName: string;
  readonly standardLength: number;
  readonly orderNumber: string;
  readonly trackingNumber: string;
  readonly description: string | undefined;
  readonly registeredBy: string;
  /** The sample's length in centimetres (issue #143); null before it was asked. */
  readonly sampleLength: number | null;
  readonly components: readonly BomComponentSnapshot[];
}

// The composition before and after an edit that replaced it wholesale.
export interface BomCompositionReplacement {
  readonly previous: readonly BomComponentSnapshot[];
  readonly current: readonly BomComponentSnapshot[];
}
