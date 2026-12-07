// Plain-data snapshots of an MI, as carried by its domain events — so a
// subscriber (audit-logging) can show what was registered, replaced or
// removed without reaching into this module's value objects.
export interface MiMaterialSnapshot {
  readonly name: string;
}

export interface MiComponentSnapshot {
  readonly name: string;
  readonly materials: readonly MiMaterialSnapshot[];
}

export interface ManufacturingInstructionSnapshot {
  readonly miCode: string;
  readonly standardLength: number;
  readonly productId: string;
  /** The product's full name. */
  readonly productName: string;
  /** The product's full code — `null` only before the product tree. */
  readonly productCode: string | null;
  readonly components: readonly MiComponentSnapshot[];
}

/** One field an edit really changed — never one resent unchanged. */
export interface MiFieldChange {
  readonly field: string;
  readonly previousValue: string;
  readonly newValue: string;
}

/** The composition before and after an edit that replaced or corrected it. */
export interface MiCompositionReplacement {
  readonly previous: readonly MiComponentSnapshot[];
  readonly current: readonly MiComponentSnapshot[];
}
