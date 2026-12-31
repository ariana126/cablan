import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import {
  BomControllerFilterOptions200,
  BomExportFormat,
  BomControllerGet200,
  BomControllerGet200ComponentsItem,
  BomControllerReport200,
  BomControllerReport200ItemsItem,
  BomReportFiltersDto,
} from '../../api/model';
import { BomsService } from '../../api/boms/boms.service';
import { DownloadedFile, toDownloadedFile } from '../files/downloaded-file';
import { AppApprovalStatus } from '../i18n/approval-labels';
import { AppShiftRef } from '../shift-scheduling/shift-scheduling-gateway';
import { AppBomEditRecord, toAppBomEditHistory } from './bom-edit-history';
import { measuredOrNull } from './unmeasured-weight';

/** What the export is saved as when the API's `Content-Disposition` names nothing. */
export const BOM_EXPORT_FILE_NAME = 'گزارش-آنالیز-های-روزانه.xlsx';

/** One row of the daily-BOM report list — every field always present, unlike the generated item. */
export interface AppBomReportRow {
  readonly id: string;
  readonly orderNumber: string;
  readonly trackingNumber: string;
  readonly registeredAt: string;
  readonly registeredBy: string;
  readonly miCode: string;
  /** The product's full name, as the daily BOM recorded it. */
  readonly productName: string;
  /** «کد محصول» — the product's full code; `null` for a product the tree's carry-over has not
   * reached yet. */
  readonly productCode: string | null;
  readonly approvalStatus: AppApprovalStatus;
  /** Whoever approved or rejected it («تایید/رد کننده»); `null` while pending. */
  readonly reviewedBy: string | null;
  /** «طول نمونه» in whole centimetres (issue #143); `null` for one registered before it existed. */
  readonly sampleLength: number | null;
  /** «جزئیات ویرایش» — every correction, oldest first; empty when never corrected. */
  readonly editHistory: readonly AppBomEditRecord[];
  /** Whether «نمونه گیری مجدد» is offered: the latest daily BOM of its tracking number, rejected.
   * Decided server-side — never re-derive it from the status. */
  readonly resamplable: boolean;
}

export interface AppBomReportPage {
  readonly items: AppBomReportRow[];
  readonly total: number;
}

/**
 * The Excel-style checkbox fields plus the registration time, a range or a set of shifts, exactly as
 * `BomReportFiltersDto` shapes them. **A field left `undefined` means "no filter" and must be sent
 * as an absent key; `[]` means "match nothing" and must be sent as an explicit empty array** — the
 * backend distinguishes the two on purpose, so nothing in this gateway or its caller may collapse
 * one into the other. Building the right value per field is the UI's job (`bom-reports-page.ts`);
 * this gateway only ever forwards what it is given.
 */
export interface AppBomReportFilters {
  readonly orderNumbers?: string[];
  readonly trackingNumbers?: string[];
  readonly componentNames?: string[];
  readonly miCodes?: string[];
  readonly productNames?: string[];
  readonly registeredByUsers?: string[];
  readonly approvalStatuses?: AppApprovalStatus[];
  readonly reviewers?: string[];
  readonly registeredAtFrom?: string;
  readonly registeredAtTo?: string;
  readonly shifts?: readonly AppShiftRef[];
}

export interface AppBomReportFilterOptions {
  readonly orderNumbers: string[];
  readonly trackingNumbers: string[];
  readonly componentNames: string[];
  readonly miCodes: string[];
  readonly productNames: string[];
  readonly registeredByUsers: string[];
  readonly approvalStatuses: AppApprovalStatus[];
  /** Every distinct reviewer, approvals and rejections alike; a pending daily BOM contributes none. */
  readonly reviewers: string[];
}

export interface AppBomDetailMaterial {
  readonly id: string;
  readonly name: string;
  /** `null` for a line never weighed (issue #136, `UNMEASURED_WEIGHT`). */
  readonly weight: number | null;
}

export interface AppBomDetailComponent {
  readonly id: string;
  readonly name: string;
  readonly materials: AppBomDetailMaterial[];
}

export interface AppBomDetail {
  readonly id: string;
  /** The standard BOM it is compared against; `null` — «بدون آنالیز استاندارد» — when its MI had
   * none at registration and none has been registered since. */
  readonly standardBomId: string | null;
  readonly miCode: string;
  readonly productName: string;
  readonly standardLength: number;
  /** See `AppBomReportRow.sampleLength`. */
  readonly sampleLength: number | null;
  readonly orderNumber: string;
  readonly trackingNumber: string;
  readonly registeredBy: string;
  readonly registeredAt: string;
  readonly description: string;
  readonly components: AppBomDetailComponent[];
  /** Computed server-side — never recomputed client-side. */
  readonly totalWeight: number;
  readonly approvalStatus: AppApprovalStatus;
  readonly reviewedBy: string | null;
  /** «توضیحات مدیریت» — a rejection's reason, or the reviewer's own edits noted on approval;
   * `null` while pending and on an approval with no edits. */
  readonly managementNote: string | null;
  /** See `AppBomReportRow.editHistory`. */
  readonly editHistory: readonly AppBomEditRecord[];
  /** See `AppBomReportRow.resamplable`. */
  readonly resamplable: boolean;
}

/**
 * Copies only the keys `filters` actually carries into a `BomReportFiltersDto` — a field left
 * `undefined` must not reach the request body at all (that is what "no filter" means to the
 * backend), and a plain object spread or cast would still leave the key present with an `undefined`
 * value. Conditional assignment is what actually omits it.
 */
function toFiltersDto(filters: AppBomReportFilters): BomReportFiltersDto {
  const dto: BomReportFiltersDto = {};

  if (filters.orderNumbers !== undefined) {
    dto.orderNumbers = filters.orderNumbers;
  }
  if (filters.trackingNumbers !== undefined) {
    dto.trackingNumbers = filters.trackingNumbers;
  }
  if (filters.componentNames !== undefined) {
    dto.componentNames = filters.componentNames;
  }
  if (filters.miCodes !== undefined) {
    dto.miCodes = filters.miCodes;
  }
  if (filters.productNames !== undefined) {
    dto.productNames = filters.productNames;
  }
  if (filters.registeredByUsers !== undefined) {
    dto.registeredByUsers = filters.registeredByUsers;
  }
  if (filters.approvalStatuses !== undefined) {
    dto.approvalStatuses = filters.approvalStatuses;
  }
  if (filters.reviewers !== undefined) {
    dto.reviewers = filters.reviewers;
  }
  if (filters.registeredAtFrom !== undefined) {
    dto.registeredAtFrom = filters.registeredAtFrom;
  }
  if (filters.registeredAtTo !== undefined) {
    dto.registeredAtTo = filters.registeredAtTo;
  }
  if (filters.shifts !== undefined) {
    dto.shifts = filters.shifts.map(({ date, name }) => ({ date, name }));
  }

  return dto;
}

function toAppBomReportRow(item: BomControllerReport200ItemsItem): AppBomReportRow {
  return {
    id: item.id ?? '',
    orderNumber: item.orderNumber ?? '',
    trackingNumber: item.trackingNumber ?? '',
    registeredAt: item.registeredAt ?? '',
    registeredBy: item.registeredBy ?? '',
    miCode: item.miCode ?? '',
    productName: item.productName ?? '',
    productCode: item.productCode ?? null,
    approvalStatus: item.approvalStatus ?? 'pending',
    reviewedBy: item.reviewedBy ?? null,
    sampleLength: item.sampleLength ?? null,
    editHistory: toAppBomEditHistory(item.editHistory),
    resamplable: item.resamplable ?? false,
  };
}

function toAppBomReportPage(response: BomControllerReport200): AppBomReportPage {
  return {
    items: (response.items ?? []).map(toAppBomReportRow),
    total: response.total ?? 0,
  };
}

function toAppBomReportFilterOptions(
  response: BomControllerFilterOptions200,
): AppBomReportFilterOptions {
  return {
    orderNumbers: response.orderNumbers ?? [],
    trackingNumbers: response.trackingNumbers ?? [],
    componentNames: response.componentNames ?? [],
    miCodes: response.miCodes ?? [],
    productNames: response.productNames ?? [],
    registeredByUsers: response.registeredByUsers ?? [],
    approvalStatuses: response.approvalStatuses ?? [],
    reviewers: response.reviewers ?? [],
  };
}

function toAppBomDetailComponent(
  component: BomControllerGet200ComponentsItem,
): AppBomDetailComponent {
  return {
    id: component.id ?? '',
    name: component.name ?? '',
    materials: (component.materials ?? []).map((material) => ({
      id: material.id ?? '',
      name: material.name ?? '',
      weight: measuredOrNull(material.weight),
    })),
  };
}

function toAppBomDetail(item: BomControllerGet200): AppBomDetail {
  return {
    id: item.id ?? '',
    standardBomId: item.standardBomId ?? null,
    miCode: item.miCode ?? '',
    productName: item.productName ?? '',
    standardLength: item.standardLength ?? 0,
    sampleLength: item.sampleLength ?? null,
    orderNumber: item.orderNumber ?? '',
    trackingNumber: item.trackingNumber ?? '',
    registeredBy: item.registeredBy ?? '',
    registeredAt: item.registeredAt ?? '',
    description: item.description ?? '',
    components: (item.components ?? []).map(toAppBomDetailComponent),
    totalWeight: item.totalWeight ?? 0,
    approvalStatus: item.approvalStatus ?? 'pending',
    reviewedBy: item.reviewedBy ?? null,
    managementNote: item.managementNote ?? null,
    editHistory: toAppBomEditHistory(item.editHistory),
    resamplable: item.resamplable ?? false,
  };
}

/**
 * The "گزارشگیر" (Reporter) role's own read side of the daily-BOM domain — a different endpoint
 * family from `BomsGateway`'s (`GET /boms`, register/edit/delete), which is why this is its own
 * gateway rather than another method there: the report is open to every production role,
 * paginates and filters server-side, and never fetches or holds the full dataset.
 */
@Injectable({ providedIn: 'root' })
export class BomReportGateway {
  private readonly api = inject(BomsService);

  report(
    page: number,
    pageSize: number,
    filters?: AppBomReportFilters,
  ): Observable<AppBomReportPage> {
    return this.api
      .bomControllerReport(
        filters === undefined
          ? { page, pageSize }
          : { page, pageSize, filters: toFiltersDto(filters) },
      )
      .pipe(map(toAppBomReportPage));
  }

  /**
   * The `.xlsx` workbook of every daily BOM matching `filters`, unpaginated, laid out in `format` —
   * built entirely server-side. `timeZone` is the browser's own, so «تاریخ و زمان ثبت» reads in the
   * workbook the way it reads on screen. Unlike `report` above, `filters` is always sent as its own
   * key, empty object included: the caller (`BomsPage`) always has its `filters()` in hand.
   */
  export(
    format: BomExportFormat,
    filters: AppBomReportFilters,
    timeZone: string = Intl.DateTimeFormat().resolvedOptions().timeZone,
  ): Observable<DownloadedFile> {
    return this.api
      .bomControllerExport(
        { format, timeZone, filters: toFiltersDto(filters) },
        { observe: 'response' },
      )
      .pipe(map((response) => toDownloadedFile(response, BOM_EXPORT_FILE_NAME)));
  }

  filterOptions(): Observable<AppBomReportFilterOptions> {
    return this.api.bomControllerFilterOptions().pipe(map(toAppBomReportFilterOptions));
  }

  get(id: string): Observable<AppBomDetail> {
    return this.api.bomControllerGet(id).pipe(map(toAppBomDetail));
  }
}
