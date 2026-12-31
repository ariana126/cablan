import { ApprovalStatus } from '@boms/domain/value/approval-status';
import { BomEditRecord } from '@boms/domain/value/bom-edit-record.vo';
import { ShiftRef, TimeWindow } from '@framework/application';
import { Identity } from '@framework/domain';

// The read-side port behind the reporting queries ("مشاهده آنالیز روزانه"):
// `ReportBomsHandler`, `BomFilterOptionsHandler` and `GetBomHandler` (see
// their own directories under `application/queries/`). Unlike `BomRepository`
// — which loads/saves the full write-model aggregate — this port is
// projection-shaped: pagination, filtering and sorting are pushed down into
// the query itself rather than loaded in full and sliced in memory, which is
// why it is a separate port instead of another method on `BomRepository`. See
// src/modules/boms/CLAUDE.md.
//
// A filter field left `undefined` means "unfiltered"; a filter field present
// as an empty array means "match nothing" — the caller (`BomController`,
// `ReportBomsHandler`) must preserve that distinction rather than defaulting
// a missing field to `[]`.
export interface BomReportFilters {
  readonly orderNumbers?: string[];
  readonly trackingNumbers?: string[];
  readonly componentNames?: string[];
  readonly miCodes?: string[];
  readonly productNames?: string[];
  readonly registeredByUsers?: string[];
  readonly approvalStatuses?: ApprovalStatus[];
  /**
   * Reviewer display names — whoever approved or rejected a BOM; `''` stands
   * for "no reviewer" (a pending BOM).
   */
  readonly reviewers?: string[];
  readonly registeredAtFrom?: Date;
  readonly registeredAtTo?: Date;
  /** The shifts asked for, by the day and name the calendar gives them. */
  readonly shifts?: ShiftRef[];
  /**
   * `shifts` as stretches of time, resolved by `ShiftWindowsResolver`. The
   * read ports filter by this one and never by `shifts`.
   */
  readonly registeredInWindows?: TimeWindow[];
}

export interface BomReportCriteria {
  readonly page: number;
  readonly pageSize: number;
  readonly filters: BomReportFilters;
}

export interface BomReportItemRecord {
  readonly id: string;
  readonly orderNumber: string;
  readonly trackingNumber: string;
  readonly registeredAt: Date;
  readonly registeredBy: string;
  /** The standard BOM it is pinned to (ADR 0011) — `null` while its MI has none. */
  readonly standardBomId: string | null;
  readonly miCode: string;
  readonly productName: string;
  /** The product's full code — `null` only before the product tree's carry-over. */
  readonly productCode: string | null;
  /** The sample's length in centimetres (issue #143); null before it was asked. */
  readonly sampleLength: number | null;
  readonly approvalStatus: ApprovalStatus;
  readonly reviewedBy: string | null;
  readonly managementNote: string | null;
  /** The edit details («جزئیات ویرایش»): one record per correction, oldest first. */
  readonly editHistory: readonly BomEditRecord[];
  /**
   * Whether this is the latest daily BOM of its tracking number, in
   * registration order — the fact `isResamplable` needs besides the status.
   */
  readonly isLatestOfTrackingNumber: boolean;
}

export interface BomReportSearchResult {
  readonly items: BomReportItemRecord[];
  readonly total: number;
}

export interface BomFilterOptionsRecord {
  readonly orderNumbers: string[];
  readonly trackingNumbers: string[];
  readonly componentNames: string[];
  readonly miCodes: string[];
  readonly productNames: string[];
  readonly registeredByUsers: string[];
  readonly approvalStatuses: ApprovalStatus[];
  /** Distinct non-null reviewer display names, approvals and rejections alike. */
  readonly reviewers: string[];
}

// A material line's `weight` is `null` when it was never weighed (issue #136).
export interface BomDetailMaterialRecord {
  readonly id: string;
  readonly name: string;
  readonly weight: number | null;
}

export interface BomDetailComponentRecord {
  readonly id: string;
  readonly name: string;
  readonly materials: BomDetailMaterialRecord[];
}

export interface BomDetailRecord {
  readonly id: string;
  /** The standard BOM it is pinned to (ADR 0011) — `null` while its MI has none. */
  readonly standardBomId: string | null;
  readonly miCode: string;
  readonly productName: string;
  /** The product's full code — `null` only before the product tree's carry-over. */
  readonly productCode: string | null;
  readonly standardLength: number;
  /** The sample's length in centimetres (issue #143); null before it was asked. */
  readonly sampleLength: number | null;
  readonly orderNumber: string;
  readonly trackingNumber: string;
  readonly registeredBy: string;
  readonly registeredAt: Date;
  readonly description: string | null;
  readonly approvalStatus: ApprovalStatus;
  readonly reviewedBy: string | null;
  readonly managementNote: string | null;
  /** The edit details («جزئیات ویرایش»): one record per correction, oldest first. */
  readonly editHistory: readonly BomEditRecord[];
  /**
   * Whether this is the latest daily BOM of its tracking number, in
   * registration order — the fact `isResamplable` needs besides the status.
   */
  readonly isLatestOfTrackingNumber: boolean;
  readonly components: BomDetailComponentRecord[];
}

// The export set's own shape ("خروجی اکسل آنالیز های روزانه"): every
// filtered daily BOM, unpaginated, with its full composition — but no `id`,
// since nothing downstream (the spreadsheet shaping in
// `infrastructure/spreadsheet/`) needs it. Its `standardBomId` is the pin the
// «اختلاف با استاندارد» cell is computed against (ADR 0011).
// The cloned `materialId`/`componentId` pair is carried so the export can
// leave an unmeasured line's standard weight out of the comparison (issue
// #136); neither reaches the spreadsheet.
export interface BomExportMaterialRecord {
  readonly materialId: string;
  readonly name: string;
  readonly weight: number | null;
}

export interface BomExportComponentRecord {
  readonly componentId: string;
  readonly name: string;
  readonly materials: BomExportMaterialRecord[];
}

export interface BomExportRecord {
  readonly orderNumber: string;
  readonly trackingNumber: string;
  readonly registeredAt: Date;
  readonly registeredBy: string;
  /** The standard BOM it is pinned to (ADR 0011) — `null` while its MI has none. */
  readonly standardBomId: string | null;
  readonly miCode: string;
  readonly standardLength: number;
  readonly productName: string;
  /** The product's full code — `null` only before the product tree's carry-over. */
  readonly productCode: string | null;
  readonly description: string | null;
  readonly approvalStatus: ApprovalStatus;
  readonly reviewedBy: string | null;
  readonly managementNote: string | null;
  readonly components: BomExportComponentRecord[];
}

export abstract class BomReportRepository {
  abstract search(criteria: BomReportCriteria): Promise<BomReportSearchResult>;
  abstract filterOptions(): Promise<BomFilterOptionsRecord>;
  abstract findDetailById(id: Identity): Promise<BomDetailRecord | null>;
  abstract exportRecords(filters: BomReportFilters): Promise<BomExportRecord[]>;
}
