import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import { BomsDashboardService } from '../../api/boms-dashboard/boms-dashboard.service';
import { AppBomEditRecord, toAppBomEditHistory } from '../boms/bom-edit-history';
import { measuredOrNull } from '../boms/unmeasured-weight';
import { AppApprovalStatus } from '../i18n/approval-labels';
import { toLatinDigits } from '../i18n/persian-numerals';
import { AppShiftRef } from '../shift-scheduling/shift-scheduling-gateway';
import {
  BomDashboardControllerListProductDailyBoms200,
  BomDashboardControllerListProductDailyBoms200ItemsItem,
  BomDashboardControllerListProductDailyBoms200ItemsItemLinesItem,
  BomDashboardControllerListProducts200,
  BomDashboardControllerListProducts200ItemsItem,
  DashboardProductsDto,
  ProductDailyBomsDto,
} from '../../api/model';

/** One row of the dashboard's top-level product list — the bare facts the user needs to choose a
 * product to drill into. `productId` is the only opaque identifier the page carries forward; the
 * per-product panel keys off the *name* on the wire, so it never has to remember it. */
export interface AppBomDashboardProduct {
  readonly productId: string;
  readonly productName: string;
  readonly dailyBomCount: number;
  /** The newest registration time among the product's daily BOMs in the range (ISO instant). */
  readonly lastRegisteredAt: string;
}

export interface AppBomDashboardProductList {
  readonly items: AppBomDashboardProduct[];
}

/** One material line of a daily BOM, shown against its standard (`bom-dashboard.feature`). The two
 * ids are what an inline weight correction sends back (`material-weight-edit.ts`); the names and
 * the three weights are what the dashboard shows. */
export interface AppBomDashboardDailyBomLine {
  readonly componentId: string;
  readonly componentName: string;
  readonly materialId: string;
  readonly materialName: string;
  /** `null` for a line never weighed (issue #136); its `difference` is `null` too. */
  readonly actualWeight: number | null;
  /** The weight the pinned standard BOM gives the same material of the same component; `null` for
   * a daily BOM with no standard BOM. */
  readonly standardWeight: number | null;
  /** `|actualWeight - standardWeight|` — the absolute deviation, never negative — as the API
   * computes it; the direction is the dashboard's to derive from the two weights. The score the
   * list is ordered by is the sum of these. */
  readonly difference: number | null;
}

/** One daily BOM of the per-product list, identified on screen by its order number, with its
 * tracking number shown beside it. The API sends the list highest score first, the ones without a
 * standard BOM last (the
 * sum of `|actualWeight - standardWeight|` over the BOM's lines) and that order is the only use the
 * dashboard makes of it: the score itself is not shown, and the list's order is kept exactly as it
 * arrives. `description` and `registeredBy` are optional in the schema and default to `''`, which
 * the page shows as a dash. `miCode` is what an inline weight correction re-sends. */
export interface AppBomDashboardDailyBom {
  readonly id: string;
  readonly orderNumber: string;
  readonly trackingNumber: string;
  readonly registeredAt: string;
  /** The display name of the quality-control operator who registered the daily BOM. */
  readonly registeredBy: string;
  readonly description: string;
  readonly miCode: string;
  /** The standard BOM it is scored against; `null` — «بدون آنالیز استاندارد» — when there is none.
   * The API lists those after the scored ones. */
  readonly standardBomId: string | null;
  readonly approvalStatus: AppApprovalStatus;
  /** Whoever approved or rejected it («تایید/رد کننده»); `null` while pending. */
  readonly reviewedBy: string | null;
  /** «توضیحات مدیریت» — a rejection's reason, or the reviewer's own edits noted on approval, one
   * line each; `null` while pending and on an approval with no edits. */
  readonly managementNote: string | null;
  /** «جزئیات ویرایش» — every correction, oldest first; a reviewer's own dashboard edits are not
   * among them (they go to `managementNote` on approval). Empty when never corrected. */
  readonly editHistory: readonly AppBomEditRecord[];
  readonly lines: AppBomDashboardDailyBomLine[];
}

export interface AppBomDashboardDailyBomList {
  readonly items: AppBomDashboardDailyBom[];
}

/** A range filter, expressed as ISO instants. **Both fields are optional, and their absence has
 * a different meaning than `undefined` after spread**: passing `{ from: undefined, to: undefined }`
 * is the same as passing `{}` — both are "no range, give me all-time" — and a per-field `undefined`
 * must reach the request body as an absent key, exactly the way `BomReportFiltersDto` and
 * `DashboardProductsDto` are shaped. Building the right value per field is the UI's job
 * (`features/bom-dashboard/bom-dashboard-page.ts`); this gateway only ever forwards what it is
 * given. */
export interface AppBomDashboardRange {
  readonly from?: string;
  readonly to?: string;
}

/**
 * Everything the dashboard narrows by: the registration time (a range or a set of shifts), the two
 * approval filters and the two number searches, which apply to the product list and to a product's
 * daily BOMs alike. For the shifts and each approval field **`undefined` means "no filter" and is
 * sent as an absent key, `[]` means "match nothing" and is sent as given**; in `reviewers`, `''`
 * (`NO_REVIEWER_FILTER_VALUE`) matches a daily BOM nobody has reviewed yet. A number search is the
 * text as typed: it is sent trimmed and with Latin digits (stored numbers carry them), and left out
 * when blank — the API matches it as a case-insensitive substring.
 */
export interface AppBomDashboardFilters extends AppBomDashboardRange {
  readonly shifts?: readonly AppShiftRef[];
  readonly approvalStatuses?: readonly AppApprovalStatus[];
  readonly reviewers?: readonly string[];
  readonly orderNumber?: string;
  readonly trackingNumber?: string;
}

/** A typed number search as the API wants it, or `undefined` when there is nothing to search for. */
function toNumberSearch(text: string | undefined): string | undefined {
  const search = toLatinDigits(text?.trim() ?? '');
  return search === '' ? undefined : search;
}

/** Copies only the keys `filters` carries — a plain spread would keep an `undefined` key. */
function toFiltersDto(filters: AppBomDashboardFilters): DashboardProductsDto {
  const dto: DashboardProductsDto = {};
  if (filters.from !== undefined) {
    dto.from = filters.from;
  }
  if (filters.to !== undefined) {
    dto.to = filters.to;
  }
  if (filters.shifts !== undefined) {
    dto.shifts = filters.shifts.map(({ date, name }) => ({ date, name }));
  }
  if (filters.approvalStatuses !== undefined) {
    dto.approvalStatuses = [...filters.approvalStatuses];
  }
  if (filters.reviewers !== undefined) {
    dto.reviewers = [...filters.reviewers];
  }
  const orderNumber = toNumberSearch(filters.orderNumber);
  if (orderNumber !== undefined) {
    dto.orderNumber = orderNumber;
  }
  const trackingNumber = toNumberSearch(filters.trackingNumber);
  if (trackingNumber !== undefined) {
    dto.trackingNumber = trackingNumber;
  }
  return dto;
}

function toAppBomDashboardProduct(
  item: BomDashboardControllerListProducts200ItemsItem,
): AppBomDashboardProduct {
  return {
    productId: item.productId ?? '',
    productName: item.productName ?? '',
    dailyBomCount: item.dailyBomCount ?? 0,
    lastRegisteredAt: item.lastRegisteredAt ?? '',
  };
}

function toAppBomDashboardProductList(
  response: BomDashboardControllerListProducts200,
): AppBomDashboardProductList {
  return {
    items: (response.items ?? []).map(toAppBomDashboardProduct),
  };
}

function toAppBomDashboardDailyBomLine(
  line: BomDashboardControllerListProductDailyBoms200ItemsItemLinesItem,
): AppBomDashboardDailyBomLine {
  return {
    componentId: line.componentId ?? '',
    componentName: line.componentName ?? '',
    materialId: line.materialId ?? '',
    materialName: line.materialName ?? '',
    actualWeight: measuredOrNull(line.actualWeight),
    standardWeight: line.standardWeight ?? null,
    difference: measuredOrNull(line.difference),
  };
}

function toAppBomDashboardDailyBom(
  item: BomDashboardControllerListProductDailyBoms200ItemsItem,
): AppBomDashboardDailyBom {
  return {
    id: item.id ?? '',
    orderNumber: item.orderNumber ?? '',
    trackingNumber: item.trackingNumber ?? '',
    registeredAt: item.registeredAt ?? '',
    registeredBy: item.registeredBy ?? '',
    description: item.description ?? '',
    miCode: item.miCode ?? '',
    standardBomId: item.standardBomId ?? null,
    approvalStatus: item.approvalStatus ?? 'pending',
    reviewedBy: item.reviewedBy ?? null,
    managementNote: item.managementNote ?? null,
    editHistory: toAppBomEditHistory(item.editHistory),
    lines: (item.lines ?? []).map(toAppBomDashboardDailyBomLine),
  };
}

function toAppBomDashboardDailyBomList(
  response: BomDashboardControllerListProductDailyBoms200,
): AppBomDashboardDailyBomList {
  return {
    items: (response.items ?? []).map(toAppBomDashboardDailyBom),
  };
}

/**
 * "داشبورد بررسی روزانه آنالیز ها" (`bom-dashboard.feature`) — the daily-BOM dashboard's read
 * side. Two endpoints, two methods, and a deliberately different shape from `BomReportGateway`:
 * the product list carries only the bare facts the user needs to choose a product, and the
 * per-product daily-BOM list is fetched lazily on selection (mirrors the dispatch's "fetch each
 * product's boms with their details when the user selects that product"). Nothing here holds or
 * fetches the full dataset.
 */
@Injectable({ providedIn: 'root' })
export class BomDashboardGateway {
  private readonly api = inject(BomsDashboardService);

  products(filters?: AppBomDashboardFilters): Observable<AppBomDashboardProductList> {
    const dto: DashboardProductsDto = toFiltersDto(filters ?? {});
    return this.api.bomDashboardControllerListProducts(dto).pipe(map(toAppBomDashboardProductList));
  }

  dailyBoms(
    productId: string,
    filters?: AppBomDashboardFilters,
  ): Observable<AppBomDashboardDailyBomList> {
    const dto: ProductDailyBomsDto = toFiltersDto(filters ?? {});
    return this.api
      .bomDashboardControllerListProductDailyBoms(productId, dto)
      .pipe(map(toAppBomDashboardDailyBomList));
  }
}
