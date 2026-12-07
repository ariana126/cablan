import { BomEditRecordItem } from '@boms/application/queries/bom-edit-record.read-model';
import { ApprovalStatus } from '@boms/domain/value/approval-status';

// `weight` is `null` for a line never weighed (issue #136).
export class BomDetailMaterialItem {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly weight: number | null,
  ) {}
}

export class BomDetailComponentItem {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly materials: BomDetailMaterialItem[],
  ) {}
}

// The single-BOM detail view: unlike `BomReportItem`, this carries the full
// composition, the description and `totalWeight` — the sum of every
// material's weight across every component, computed here rather than
// stored, since it is derived data with no independent existence of its own.
export class BomDetail {
  constructor(
    public readonly id: string,
    // The standard BOM it is pinned to (ADR 0011) — `null` while its MI has
    // none — and the MI code of the MI it is made by.
    public readonly standardBomId: string | null,
    public readonly miCode: string,
    public readonly productName: string,
    public readonly standardLength: number,
    public readonly orderNumber: string,
    public readonly trackingNumber: string,
    public readonly registeredBy: string,
    public readonly registeredAt: string,
    public readonly description: string | undefined,
    public readonly components: BomDetailComponentItem[],
    public readonly totalWeight: number,
    public readonly approvalStatus: ApprovalStatus,
    public readonly reviewedBy: string | null,
    public readonly managementNote: string | null,
    // The edit details («جزئیات ویرایش»), oldest first; `[]` when never
    // corrected. Review edits are never among them.
    public readonly editHistory: BomEditRecordItem[],
    // Whether this daily BOM may be re-sampled («نمونه گیری مجدد») — see
    // `isResamplable`. Computed on every read, never stored, since another
    // BOM's registration, edit or deletion changes it.
    public readonly resamplable: boolean,
    /** The product's full code — `null` only before the product tree's carry-over. */
    public readonly productCode: string | null,
    // The sample's length in centimetres (issue #143); null for a daily BOM
    // registered before it was asked.
    public readonly sampleLength: number | null,
  ) {}
}
