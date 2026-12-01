import { BomReportFilters } from '@boms/application/service/bom-report.repository';
import { ApprovalStatus } from '@boms/domain/value/approval-status';
import { BomEditRecord } from '@boms/domain/value/bom-edit-record.vo';
import { Identity } from '@framework/domain';

// The read-side port behind the daily-BOM dashboard queries (the two
// `ListDashboardProductsQuery` / `GetProductDailyBomsQuery` handlers in
// `application/queries/`). Mirrors `BomReportRepository`'s shape and
// purpose: a separate port from `BomRepository`/`BomReportRepository`
// because the dashboard is yet another genuinely projected, filtered read
// (product-grouped counts and score-sorted, weight-joined rows) that pushes
// `WHERE`/`ORDER BY` into the database rather than loading full aggregates
// and slicing in memory. The Prisma implementation, like
// `PrismaBomReportRepository`'s, bypasses `BomMapper`/`Bom.fromPersistence()`
// entirely and queries `prisma.bom`/`prisma.bomComponent` directly for a
// projected shape.
//
// As on `BomReportFilters`, a date bound absent means "unfiltered". Both
// bounds are inclusive on both ends, matching `BomReportFilters`'s
// `registeredAtFrom`/`registeredAtTo` convention. Neither bound is added to
// the query at all when the caller's `from`/`to` is `undefined` — a
// separate "from 1970 to 9999" pair would change the empty-set semantics in
// subtle ways the rest of the reporting layer never agreed on.
//
// The approval filters are the report's own (`BomReportFilters`), with its
// semantics unchanged: absent = unfiltered, `[]` = match nothing, several
// values = any of them, and `''` among the reviewers = no reviewer. Both
// reads apply them to the daily BOMs themselves, so a product row's count and
// newest registration cover only the matching daily BOMs.
//
// `orderNumber`/`trackingNumber` are the dashboard's own free-text searches,
// not the report's multi-value `orderNumbers`/`trackingNumbers`: a single
// text, matched trimmed, as a case-insensitive substring anywhere in the
// number ("TRK-600" and "6001" both match TRK-6001). Absent, empty or
// whitespace-only means unfiltered. They AND with every other filter.
export interface BomDashboardFilters extends Pick<
  BomReportFilters,
  'approvalStatuses' | 'reviewers'
> {
  readonly from?: Date;
  readonly to?: Date;
  readonly orderNumber?: string;
  readonly trackingNumber?: string;
}

export interface ProductDashboardSummaryRecord {
  readonly productId: string;
  readonly productName: string;
  /** The product's full code — `null` only before the product tree's carry-over. */
  readonly productCode: string | null;
  readonly dailyBomCount: number;
  /** The newest registration time among the product's daily BOMs in the range. */
  readonly lastRegisteredAt: Date;
}

export interface ProductDailyBomMaterialRecord {
  readonly componentId: string;
  readonly componentName: string;
  readonly materialId: string;
  readonly materialName: string;
  /** `null` for a line never weighed (issue #136). */
  readonly actualWeight: number | null;
}

export interface ProductDailyBomRecord {
  readonly id: string;
  readonly orderNumber: string;
  readonly trackingNumber: string;
  readonly registeredAt: Date;
  /** The display name of the QC operator who registered the daily BOM. */
  readonly registeredBy: string;
  readonly description: string | null;
  readonly standardBomMiCode: string;
  /** The sample's length in centimetres (issue #143); null before it was asked. */
  readonly sampleLength: number | null;
  readonly approvalStatus: ApprovalStatus;
  readonly reviewedBy: string | null;
  readonly managementNote: string | null;
  /** The edit details («جزئیات ویرایش»): one record per correction, oldest first. */
  readonly editHistory: readonly BomEditRecord[];
  readonly materials: ProductDailyBomMaterialRecord[];
}

export abstract class BomDashboardRepository {
  /**
   * Returns every product with at least one daily BOM matching the filters,
   * counted over the matching daily BOMs only, sorted by product name ascending. The productId/productName pair is
   * denormalised onto `bom` at registration (alongside `standardBomMiCode`/
   * etc., via the `standard_bom` join at write time), so the
   * underlying group-by can be done in SQL without a second hop.
   */
  abstract listDashboardProducts(
    filters: BomDashboardFilters,
  ): Promise<ProductDashboardSummaryRecord[]>;

  /**
   * Returns every daily BOM for the given product matching the filters, with
   * its (cloned) composition flattened to one row per material — the shape
   * `GetProductDailyBomsHandler` joins to the standard BOM's composition to
   * compute the score. Repository order is implementation detail; the
   * handler sorts the returned records by score desc before mapping.
   */
  abstract listProductDailyBoms(
    productId: Identity,
    filters: BomDashboardFilters,
  ): Promise<ProductDailyBomRecord[]>;
}
