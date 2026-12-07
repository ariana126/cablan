// The read-side port behind the standard BOM reporting queries — mirrors
// `BomReportRepository` in `boms/`.
//
// A filter field absent means "unfiltered"; present as an empty array means
// "match nothing" — the caller (`StandardBomController`,
// `ReportStandardBomsHandler`) must preserve that distinction rather than
// defaulting a missing field to `[]`.
export interface StandardBomReportFilters {
  readonly activeStatuses?: boolean[];
  readonly productNames?: string[];
  readonly componentNames?: string[];
  readonly miCodes?: string[];
}

export interface StandardBomReportCriteria {
  readonly page: number;
  readonly pageSize: number;
  readonly filters: StandardBomReportFilters;
  readonly sortBy?: 'productName';
  readonly sortDir?: 'asc' | 'desc';
}

// Rows sort by MI code, then in registration order, oldest first — «به ترتیب
// ثبت» (ADR 0011); the export follows the same order.
export interface StandardBomReportItemRecord {
  readonly id: string;
  readonly miCode: string;
  readonly productName: string;
  readonly active: boolean;
  readonly manufacturingInstructionId: string;
  readonly registeredAt: Date;
  /** Whether it is its MI's current standard BOM («جاری»). */
  readonly isCurrent: boolean;
}

export interface StandardBomReportSearchResult {
  readonly items: StandardBomReportItemRecord[];
  readonly total: number;
}

export interface StandardBomFilterOptionsRecord {
  readonly activeStatuses: boolean[];
  readonly productNames: string[];
  readonly componentNames: string[];
  readonly miCodes: string[];
}

// The export set's own shape ("خروجی اکسل آنالیز های استاندارد"): every
// filtered standard BOM, unpaginated, with its full composition — mirrors
// `BomExportRecord` in `boms/`. No `id`, since nothing downstream (the
// spreadsheet shaping in `infrastructure/spreadsheet/`) needs it. See
// src/modules/manufacturing-instructions/CLAUDE.md.
export interface StandardBomExportMaterialRecord {
  readonly name: string;
  readonly weight: number;
}

export interface StandardBomExportComponentRecord {
  readonly name: string;
  readonly materials: StandardBomExportMaterialRecord[];
}

export interface StandardBomExportRecord {
  readonly miCode: string;
  readonly standardLength: number;
  /** Whether it is its MI's current standard BOM («جاری»). */
  readonly isCurrent: boolean;
  readonly active: boolean;
  readonly productName: string;
  readonly description: string | null;
  readonly components: StandardBomExportComponentRecord[];
}

export abstract class StandardBomReportRepository {
  abstract search(
    criteria: StandardBomReportCriteria,
  ): Promise<StandardBomReportSearchResult>;

  abstract filterOptions(): Promise<StandardBomFilterOptionsRecord>;

  abstract exportRecords(
    filters: StandardBomReportFilters,
  ): Promise<StandardBomExportRecord[]>;
}
