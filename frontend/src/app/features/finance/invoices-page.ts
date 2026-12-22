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
import { AppSalesInvoice, InvoicesGateway } from '../../core/finance/invoices-gateway';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PageHeader } from '../../ui/page-header/page-header';
import { PagedRows } from '../../ui/paged-rows/paged-rows';
import { RowsPaginator } from '../../ui/paged-rows/rows-paginator';
import { TableSearch } from '../../ui/table-search/table-search';
import { NOTHING } from './account-labels';
import { InvoiceFlagTag } from './invoice-flag-tag';
import { InvoiceStatusBadge } from './invoice-status-badge';
import { readFailure } from './read-failure';
import {
  INVOICE_SEARCH_LABEL,
  INVOICES_TITLE,
  invoicesSummary,
  matchesInvoice,
  NO_INVOICES,
  SALES_INVOICE_FILTER_CHOICES,
  SalesInvoiceFilter,
  salesInvoiceTitle,
} from './sales-invoice-labels';

const DISPLAYED_COLUMNS = ['number', 'date', 'customer', 'amount', 'stillOwed', 'status', 'flags'];

/**
 * `/finance/invoices` — «مالی › فاکتورهای بدون پیش‌فاکتور» (finance area 3b): the sales invoices no
 * pro-forma stands behind, wholly or in part, newest first as the API orders them, read live. It
 * opens on those whose settlement terms nobody has entered yet; the summary counts and sums exactly
 * those, whatever is chosen or searched.
 *
 * **The markup is a contract**: the `h1` and the `<table mat-table>` (`aria-label`) both «فاکتورهای
 * بدون پیش‌فاکتور»; a `mat-select` «وضعیت» and a searchbox «جستجوی شماره، مشتری یا کد تفصیلی»;
 * `thead th` «شماره»، «تاریخ»، «مشتری»، «مبلغ بدون پیش‌فاکتور»، «باقی‌مانده»، «وضعیت»، «هشدار», «-» for
 * whatever an invoice has not; the sheet's progress bar only while loading; «فاکتوری یافت نشد.» in a
 * `<p>` for none; the Nosa or ordinary `role="alert"` on a failure.
 *
 * The number links to `/finance/invoices/:reference`, its hit area stretched over the row (as on
 * `/finance/proformas`). An invoice Nosa dropped shows «-» there, still a link, named by reference.
 */
@Component({
  selector: 'app-invoices-page',
  imports: [
    DataSheet,
    EmptyState,
    ErrorBanner,
    Icon,
    InvoiceFlagTag,
    InvoiceStatusBadge,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatFormField,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatLabel,
    MatOption,
    MatRow,
    MatRowDef,
    MatSelect,
    MatTable,
    PageHeader,
    RouterLink,
    RowsPaginator,
    TableSearch,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page stack">
      <app-page-header
        [heading]="title"
        description="فاکتورهای فروشی که همه یا بخشی از آن‌ها پیش‌فاکتور ندارد، جدیدترین در بالا"
      />

      <app-data-sheet
        heading="فهرست فاکتورها"
        [count]="invoicesResource.hasValue() && !loading() ? rows().length : null"
        [loading]="loading()"
        loadingLabel="در حال بارگذاری فاکتورها"
      >
        <!-- One block per slot: content projection places a block by its single root node. -->
        @if (all().length > 0) {
          <app-table-search sheetSearch [label]="searchLabel" [(value)]="query" />
        }
        @if (all().length > 0) {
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
        @if (all().length > 0) {
          <p sheetChips class="summary">{{ summary() }}</p>
        }

        @if (loading()) {
          <!-- The sheet's progress bar says it. -->
        } @else if (failure() === 'sales-data-unavailable') {
          <app-error-banner
            message="اطلاعات نوسا در دسترس نیست."
            detail="فاکتورها مستقیم از نوسا خوانده می‌شوند؛ کمی بعد دوباره تلاش کنید."
            retryLabel="تلاش دوباره"
            (retry)="invoicesResource.reload()"
          />
        } @else if (failure()) {
          <app-error-banner
            message="فهرست فاکتورهای بدون پیش‌فاکتور بارگذاری نشد."
            retryLabel="تلاش دوباره"
            (retry)="invoicesResource.reload()"
          />
        } @else if (rows().length === 0) {
          @if (query().trim() === '') {
            <app-empty-state [message]="noInvoices" />
          } @else {
            <app-empty-state
              [message]="noInvoices"
              description="املای جستجو و وضعیت انتخاب‌شده را بررسی کنید."
              actionLabel="پاک کردن جستجو"
              (action)="query.set('')"
            />
          }
        } @else {
          <table
            mat-table
            class="table--labelled-title"
            [dataSource]="paged.pageRows()"
            [attr.aria-label]="title"
          >
            <ng-container matColumnDef="number">
              <th mat-header-cell *matHeaderCellDef>شماره</th>
              <td mat-cell *matCellDef="let invoice">
                <a
                  class="cell-id invoice-link"
                  [routerLink]="['/finance/invoices', invoice.reference]"
                  [attr.aria-label]="invoice.number ? null : nameOf(invoice)"
                  ><bdi>{{ invoice.number ?? nothing }}</bdi></a
                >
                <!-- A card's "opens" arrow, shown in the card layout only; decoration, taps go
                     through it to the link's stretched hit area. -->
                <mat-icon appIcon="next" class="invoice-chevron" />
              </td>
            </ng-container>

            <ng-container matColumnDef="date">
              <th mat-header-cell *matHeaderCellDef><span class="cell-end">تاریخ</span></th>
              <td mat-cell *matCellDef="let invoice">
                <span class="cell-end">{{ jalali(invoice.date) }}</span>
              </td>
            </ng-container>

            <ng-container matColumnDef="customer">
              <th mat-header-cell *matHeaderCellDef>مشتری</th>
              <td mat-cell *matCellDef="let invoice">
                {{ invoice.customer?.name ?? invoice.customer?.detailCode ?? nothing }}
              </td>
            </ng-container>

            <ng-container matColumnDef="amount">
              <th mat-header-cell *matHeaderCellDef>
                <span class="cell-end">مبلغ بدون پیش‌فاکتور</span>
              </th>
              <td mat-cell *matCellDef="let invoice">
                <span class="cell-end">{{ amount(invoice.amount) }}</span>
              </td>
            </ng-container>

            <ng-container matColumnDef="stillOwed">
              <th mat-header-cell *matHeaderCellDef><span class="cell-end">باقی‌مانده</span></th>
              <td mat-cell *matCellDef="let invoice">
                <span class="cell-end">{{ amount(invoice.stillOwed) }}</span>
              </td>
            </ng-container>

            <ng-container matColumnDef="status">
              <th mat-header-cell *matHeaderCellDef>وضعیت</th>
              <td mat-cell *matCellDef="let invoice" class="status-cell">
                <app-invoice-status-badge [status]="invoice.status" />
              </td>
            </ng-container>

            <ng-container matColumnDef="flags">
              <th mat-header-cell *matHeaderCellDef>هشدار</th>
              <td mat-cell *matCellDef="let invoice">
                @if (invoice.flags.length) {
                  <ul class="flag-list">
                    @for (flag of invoice.flags; track flag) {
                      <li><app-invoice-flag-tag [flag]="flag" /></li>
                    }
                  </ul>
                } @else {
                  {{ nothing }}
                }
              </td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
            <tr mat-row *matRowDef="let invoice; columns: displayedColumns"></tr>
          </table>
        }

        @if (!failure()) {
          <app-rows-paginator sheetFooter [rows]="paged" />
        }
      </app-data-sheet>
    </div>
  `,
  styleUrl: './invoices-page.scss',
})
export class InvoicesPage {
  private readonly gateway = inject(InvoicesGateway);

  protected readonly displayedColumns = DISPLAYED_COLUMNS;
  protected readonly title = INVOICES_TITLE;
  protected readonly searchLabel = INVOICE_SEARCH_LABEL;
  protected readonly noInvoices = NO_INVOICES;
  protected readonly nothing = NOTHING;
  protected readonly statusChoices = SALES_INVOICE_FILTER_CHOICES;

  /** The «وضعیت» filter — the invoices still without terms until the visitor picks another. */
  protected readonly statusFilter = signal<SalesInvoiceFilter>('without-terms');

  /** What the search box has typed. */
  protected readonly query = signal('');

  protected readonly invoicesResource = rxResource({
    stream: () => this.gateway.list(),
    defaultValue: [] as AppSalesInvoice[],
  });

  protected readonly loading = computed(() => this.invoicesResource.isLoading());
  protected readonly failure = computed(() => readFailure(this.invoicesResource.error()));

  /** Every invoice, or none while the list is loading or has failed. */
  protected readonly all = computed<AppSalesInvoice[]>(() =>
    this.invoicesResource.hasValue() ? this.invoicesResource.value() : [],
  );

  protected readonly summary = computed(() => invoicesSummary(this.all()));

  protected readonly rows = computed<AppSalesInvoice[]>(() => {
    const filter = this.statusFilter();
    const query = this.query();
    return this.all().filter(
      (invoice) =>
        (filter === 'all' || invoice.status === filter) && matchesInvoice(invoice, query),
    );
  });

  /** The page of those rows the table shows; another filter or search starts from the first. */
  protected readonly paged = new PagedRows(
    this.rows,
    computed(() => `${this.statusFilter()} ${this.query()}`),
  );

  protected nameOf(invoice: AppSalesInvoice): string {
    return salesInvoiceTitle(invoice);
  }

  protected amount(value: number | null): string {
    return value === null ? NOTHING : formatPersianNumber(value);
  }

  protected jalali(isoDate: string | null): string {
    return isoDate === null ? NOTHING : formatJalaliCalendarDate(isoDate);
  }
}
