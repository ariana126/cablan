import { BomEditRecordItem } from '@boms/application/queries/bom-edit-record.read-model';
import { ApprovalStatus } from '@boms/domain/value/approval-status';

// The report list's own shape — deliberately narrower than `BomReadModel`:
// no composition, no description, no standardLength (see
// "قانون: لیست آنالیز های روزانه شامل متراژ استاندارد، اجزا، مواد اولیه،
// توضیحات و جمع وزن مواد اولیه نیست" in reporting-bom.feature).
export class BomReportItem {
  constructor(
    public readonly id: string,
    public readonly orderNumber: string,
    public readonly trackingNumber: string,
    public readonly registeredAt: string,
    public readonly registeredBy: string,
    public readonly miCode: string,
    public readonly productName: string,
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
    // The standard BOM it is pinned to (ADR 0011) — `null` while its MI has
    // none.
    public readonly standardBomId: string | null,
  ) {}
}

export class BomReportPage {
  constructor(
    public readonly items: BomReportItem[],
    public readonly total: number,
  ) {}
}
