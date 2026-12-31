import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatOption, MatSelect } from '@angular/material/select';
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
import { RouterLink } from '@angular/router';

import { formatJalaliCalendarDate } from '../../core/date/calendar-date';
import { AppProforma, ProformasGateway } from '../../core/finance/proformas-gateway';
import { PROBLEM, toProblemDetails } from '../../core/http/problem-details';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PageHeader } from '../../ui/page-header/page-header';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { PagedRows } from '../../ui/paged-rows/paged-rows';
import { RowsPaginator } from '../../ui/paged-rows/rows-paginator';
import { ProformaFlagTag } from './proforma-flag-tag';
import { admitsStatus, ProformaStatusFilter, STATUS_FILTER_CHOICES } from './proforma-labels';
import { ProformaStatusBadge } from './proforma-status-badge';

const DISPLAYED_COLUMNS = [
  'number',
  'date',
  'validUntil',
  'customer',
  'detailCode',
  'finalAmount',
  'invoices',
  'status',
  'flags',
];

/**
 * `/finance/proformas` — «فروش › پیش‌فاکتورها» (finance area 0, ADR 0012): Nosa's series-20
 * pro-formas from the finance start date on, newest first, read live. The API does the choosing
 * and the ordering, and answers every status; since area 1 (pro-forma status) the page filters by
 * status itself — «باز» (awaiting and approved) by default — and counts and pages what is left.
 *
 * **The markup is a contract** with the acceptance suite: the `h1` «پیش‌فاکتورها»; a `mat-select`
 * labelled «وضعیت» in the sheet's filter slot; a native `<table mat-table>` named «پیش‌فاکتورها»
 * (`aria-label`) whose `thead th` name the columns — «شماره»، «تاریخ»، «اعتبار تا»، «مشتری»، «کد
 * تفصیلی»، «مبلغ نهایی (ریال)»، «فاکتورها»، «وضعیت»، «هشدار» — and whose `tbody tr` / `td` are the
 * pro-formas; the number a link named by the number alone, to `/finance/proformas/:reference`;
 * «فاکتورها» the count of its invoices, «-» for none; the description says they are on the
 * pro-forma's page; «هشدار» one tag per flag in a list, empty for none; the data sheet's
 * `mat-progress-bar` (`role="progressbar"`) only while loading; «پیش‌فاکتوری یافت نشد» in a `<p>`
 * for none (under the filter too); and instead of the table a `role="alert"`: «اطلاعات نوسا در
 * دسترس نیست.» for a 503 `sales-data-unavailable`, the ordinary «فهرست پیش‌فاکتورها بارگذاری نشد.»
 * for any other failure.
 *
 * A click anywhere on a row opens its pro-forma: the number link's hit area is stretched over the row
 * (as on `/orders`), never a click handler on the `tr`, so the link stays the row's one control. On a
 * phone each card shows a decorative `next` arrow at its end edge.
 */
@Component({
  selector: 'app-proformas-page',
  imports: [
    DataSheet,
    EmptyState,
    ErrorBanner,
    Icon,
    MatCell,
    MatFormField,
    MatLabel,
    MatOption,
    MatSelect,
    MatCellDef,
    MatColumnDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatRow,
    MatRowDef,
    MatTable,
    PageHeader,
    PersianNumberPipe,
    ProformaFlagTag,
    ProformaStatusBadge,
    RouterLink,
    RowsPaginator,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page stack">
      <app-page-header
        heading="پیش‌فاکتورها"
        description="پیش‌فاکتورهای فروش نوسا از تاریخ شروع مالی، جدیدترین در بالا. فاکتورهای صادرشده‌ی هر پیش‌فاکتور در صفحه‌ی همان پیش‌فاکتور است."
      />

      <app-data-sheet
        heading="فهرست پیش‌فاکتورها"
        [count]="proformasResource.isLoading() || proformasResource.error() ? null : rows().length"
        [loading]="proformasResource.isLoading()"
        loadingLabel="در حال بارگذاری پیش‌فاکتورها"
      >
        @if (proformasResource.hasValue()) {
          <mat-form-field
            sheetFilters
            class="status-filter"
            appearance="outline"
            subscriptSizing="dynamic"
          >
            <mat-label>وضعیت</mat-label>
            <mat-select [(value)]="statusFilter">
              @for (choice of statusChoices; track choice.value) {
                <mat-option [value]="choice.value">{{ choice.label }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        }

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
          <table
            mat-table
            class="table--labelled-title"
            [dataSource]="paged.pageRows()"
            aria-label="پیش‌فاکتورها"
          >
            <ng-container matColumnDef="number">
              <th mat-header-cell *matHeaderCellDef>شماره</th>
              <td mat-cell *matCellDef="let proforma">
                <a
                  class="cell-id proforma-link"
                  [routerLink]="['/finance/proformas', proforma.reference]"
                  ><bdi>{{ proforma.number }}</bdi></a
                >
                <!-- A card's "opens" arrow, shown in the card layout only; decoration, taps go
                     through it to the link's stretched hit area. -->
                <mat-icon appIcon="next" class="proforma-chevron" />
              </td>
            </ng-container>

            <ng-container matColumnDef="date">
              <th mat-header-cell *matHeaderCellDef><span class="cell-end">تاریخ</span></th>
              <td mat-cell *matCellDef="let proforma">
                <span class="cell-end">{{ jalali(proforma.date) }}</span>
              </td>
            </ng-container>

            <ng-container matColumnDef="validUntil">
              <th mat-header-cell *matHeaderCellDef><span class="cell-end">اعتبار تا</span></th>
              <td mat-cell *matCellDef="let proforma">
                @if (proforma.validUntil; as validUntil) {
                  <span class="cell-end">{{ jalali(validUntil) }}</span>
                } @else {
                  <span class="cell-end cell-missing">ثبت نشده</span>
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
              <th mat-header-cell *matHeaderCellDef>
                <span class="cell-end">مبلغ نهایی (ریال)</span>
              </th>
              <td mat-cell *matCellDef="let proforma">
                <span class="cell-end">{{ proforma.finalAmount | persianNumber }}</span>
              </td>
            </ng-container>

            <ng-container matColumnDef="invoices">
              <th mat-header-cell *matHeaderCellDef><span class="cell-end">فاکتورها</span></th>
              <td mat-cell *matCellDef="let proforma">
                @if (proforma.invoiceCount > 0) {
                  <span class="cell-end">{{ proforma.invoiceCount | persianNumber }}</span>
                } @else {
                  <span class="cell-end cell-missing">-</span>
                }
              </td>
            </ng-container>

            <ng-container matColumnDef="status">
              <th mat-header-cell *matHeaderCellDef>وضعیت</th>
              <td mat-cell *matCellDef="let proforma">
                <app-proforma-status-badge [status]="proforma.status" />
              </td>
            </ng-container>

            <ng-container matColumnDef="flags">
              <th mat-header-cell *matHeaderCellDef>هشدار</th>
              <td mat-cell *matCellDef="let proforma">
                @if (proforma.flags.length) {
                  <ul class="flag-list">
                    @for (flag of proforma.flags; track flag) {
                      <li><app-proforma-flag-tag [flag]="flag" /></li>
                    }
                  </ul>
                }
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
  protected readonly statusChoices = STATUS_FILTER_CHOICES;

  /** The «وضعیت» filter — «باز» until the visitor picks another. */
  protected readonly statusFilter = signal<ProformaStatusFilter>('open');

  protected readonly proformasResource = rxResource({
    stream: () => this.gateway.list(),
    defaultValue: [] as AppProforma[],
  });

  /** The pro-formas the filter lets through, or none while loading or failed — `value()` throws in
   * an error state. Typed explicitly: the table's row context otherwise infers `any`. */
  protected readonly rows = computed<AppProforma[]>(() => {
    if (!this.proformasResource.hasValue()) {
      return [];
    }
    const filter = this.statusFilter();
    return this.proformasResource
      .value()
      .filter((proforma) => admitsStatus(filter, proforma.status));
  });

  /** The page of the pro-formas the table shows; another status filter starts from the first. */
  protected readonly paged = new PagedRows(this.rows, this.statusFilter);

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
