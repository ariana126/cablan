import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable,
} from '@angular/material/table';

import { formatJalaliCalendarDate } from '../../core/date/calendar-date';
import { AppProforma, ProformasGateway } from '../../core/finance/proformas-gateway';
import { PROBLEM, toProblemDetails } from '../../core/http/problem-details';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { PageHeader } from '../../ui/page-header/page-header';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { PagedRows } from '../../ui/paged-rows/paged-rows';
import { RowsPaginator } from '../../ui/paged-rows/rows-paginator';

const DISPLAYED_COLUMNS = ['number', 'date', 'validUntil', 'customer', 'detailCode', 'finalAmount'];

/**
 * `/finance/proformas` — «مالی › پیش‌فاکتورها» (finance area 0, ADR 0012): Nosa's series-20
 * pro-formas from the finance start date on, newest first, read live and only read. The API does
 * the choosing and the ordering; this page only shows what it answers.
 *
 * **The markup is a contract** with the acceptance suite: the `h1` «پیش‌فاکتورها»; a native
 * `<table mat-table>` named «پیش‌فاکتورها» (`aria-label`) whose `thead th` name the columns —
 * «شماره»، «تاریخ»، «اعتبار تا»، «مشتری»، «کد تفصیلی»، «مبلغ نهایی» — and whose `tbody tr` / `td`
 * are the pro-formas; the data sheet's `mat-progress-bar` (`role="progressbar"`) only while
 * loading; «پیش‌فاکتوری یافت نشد» in a `<p>` for none; and instead of the table a `role="alert"`:
 * «اطلاعات نوسا در دسترس نیست.» for a 503 `sales-data-unavailable`, the ordinary «فهرست پیش‌فاکتورها
 * بارگذاری نشد.» for any other failure.
 */
@Component({
  selector: 'app-proformas-page',
  imports: [
    DataSheet,
    EmptyState,
    ErrorBanner,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatRow,
    MatRowDef,
    MatTable,
    PageHeader,
    PersianNumberPipe,
    RowsPaginator,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page stack">
      <app-page-header
        heading="پیش‌فاکتورها"
        description="پیش‌فاکتورهای فروش نوسا از تاریخ شروع مالی، جدیدترین در بالا"
      />

      <app-data-sheet
        heading="فهرست پیش‌فاکتورها"
        [count]="proformasResource.isLoading() || proformasResource.error() ? null : rows().length"
        [loading]="proformasResource.isLoading()"
        loadingLabel="در حال بارگذاری پیش‌فاکتورها"
      >
        @if (proformasResource.isLoading()) {
          <!-- The sheet's progress bar says it; nothing to draw until the answer arrives. -->
        } @else if (salesDataUnavailable()) {
          <app-error-banner
            message="اطلاعات نوسا در دسترس نیست."
            detail="پیش‌فاکتورها مستقیم از نوسا خوانده می‌شوند؛ کمی بعد دوباره تلاش کنید."
            retryLabel="تلاش دوباره"
            (retry)="proformasResource.reload()"
          />
        } @else if (proformasResource.error()) {
          <app-error-banner
            message="فهرست پیش‌فاکتورها بارگذاری نشد."
            retryLabel="تلاش دوباره"
            (retry)="proformasResource.reload()"
          />
        } @else if (rows().length === 0) {
          <app-empty-state message="پیش‌فاکتوری یافت نشد" />
        } @else {
          <table mat-table [dataSource]="paged.pageRows()" aria-label="پیش‌فاکتورها">
            <ng-container matColumnDef="number">
              <th mat-header-cell *matHeaderCellDef>شماره</th>
              <td mat-cell *matCellDef="let proforma">
                <bdi class="cell-id">{{ proforma.number }}</bdi>
              </td>
            </ng-container>

            <ng-container matColumnDef="date">
              <th mat-header-cell *matHeaderCellDef>تاریخ</th>
              <td mat-cell *matCellDef="let proforma">
                <span class="cell-end">{{ jalali(proforma.date) }}</span>
              </td>
            </ng-container>

            <ng-container matColumnDef="validUntil">
              <th mat-header-cell *matHeaderCellDef>اعتبار تا</th>
              <td mat-cell *matCellDef="let proforma">
                @if (proforma.validUntil; as validUntil) {
                  <span class="cell-end">{{ jalali(validUntil) }}</span>
                } @else {
                  <span class="cell-missing">ثبت نشده</span>
                }
              </td>
            </ng-container>

            <ng-container matColumnDef="customer">
              <th mat-header-cell *matHeaderCellDef>مشتری</th>
              <td mat-cell *matCellDef="let proforma">
                @if (proforma.customer.name; as name) {
                  {{ name }}
                } @else {
                  <span class="cell-missing">نامشخص</span>
                }
              </td>
            </ng-container>

            <ng-container matColumnDef="detailCode">
              <th mat-header-cell *matHeaderCellDef>کد تفصیلی</th>
              <td mat-cell *matCellDef="let proforma">
                @if (proforma.customer.detailCode; as detailCode) {
                  <bdi class="cell-id">{{ detailCode }}</bdi>
                } @else {
                  <span class="cell-missing">—</span>
                }
              </td>
            </ng-container>

            <ng-container matColumnDef="finalAmount">
              <th mat-header-cell *matHeaderCellDef>مبلغ نهایی</th>
              <td mat-cell *matCellDef="let proforma">
                <span class="cell-end">{{ proforma.finalAmount | persianNumber }}</span>
              </td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
            <tr mat-row *matRowDef="let proforma; columns: displayedColumns"></tr>
          </table>
        }

        <app-rows-paginator sheetFooter [rows]="paged" />
      </app-data-sheet>
    </div>
  `,
  styleUrl: './proformas-page.scss',
})
export class ProformasPage {
  private readonly gateway = inject(ProformasGateway);

  protected readonly displayedColumns = DISPLAYED_COLUMNS;

  protected readonly proformasResource = rxResource({
    stream: () => this.gateway.list(),
    defaultValue: [] as AppProforma[],
  });

  /** The pro-formas, or none while loading or failed — `value()` throws in an error state. Typed
   * explicitly: the table's row context otherwise infers `any`. */
  protected readonly rows = computed<AppProforma[]>(() =>
    this.proformasResource.hasValue() ? this.proformasResource.value() : [],
  );

  /** The page of the pro-formas the table shows. */
  protected readonly paged = new PagedRows(this.rows);

  /**
   * Whether the API refused because Nosa cannot be read — 503 `sales-data-unavailable`, by its
   * problem `type`. Every other failure (a 403 after a role change, a 404 once finance was
   * switched off, a 500, a dropped connection) is the ordinary «… بارگذاری نشد.» instead.
   */
  protected readonly salesDataUnavailable = computed(() => {
    const error = this.proformasResource.error();
    return (
      error instanceof HttpErrorResponse &&
      error.status === 503 &&
      toProblemDetails(error)?.type === PROBLEM.salesDataUnavailable
    );
  });

  /** An ISO calendar date as a visitor reads it: Jalali, Persian digits, `۱۴۰۵/۰۹/۱۴`. */
  protected jalali(isoDate: string): string {
    return formatJalaliCalendarDate(isoDate);
  }
}
