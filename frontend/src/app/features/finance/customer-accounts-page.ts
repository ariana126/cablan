import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatIcon } from '@angular/material/icon';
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

import {
  AppCustomerAccountSummary,
  CustomerAccountsGateway,
} from '../../core/finance/customer-accounts-gateway';
import { PROBLEM, toProblemDetails } from '../../core/http/problem-details';
import { matchesSearch } from '../../core/i18n/search-normalizer';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PageHeader } from '../../ui/page-header/page-header';
import { PagedRows } from '../../ui/paged-rows/paged-rows';
import { RowsPaginator } from '../../ui/paged-rows/rows-paginator';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { TableSearch } from '../../ui/table-search/table-search';
import {
  accountFlagsText,
  ACCOUNT_SEARCH_LABEL,
  NO_ACCOUNT_MATCHES,
  NO_ACCOUNT_MATCHES_HINT,
} from './account-labels';

const DISPLAYED_COLUMNS = [
  'detailCode',
  'customer',
  'unallocated',
  'creditBalance',
  'firmOutstanding',
  'flags',
];

/**
 * `/finance/customer-accounts` — «مالی › حساب‌های مشتریان» (finance area 4, design
 * `2026-12-21-finance-receipts-credit-design.md` §5.4): every customer with a receipt, a credit or a
 * firm obligation, by detail code as the API orders them, each linking to its account.
 *
 * **The markup is a contract** with the acceptance suite: the `h1` and the `<table mat-table>`
 * (`aria-label`) both «حساب‌های مشتریان»; `thead th` «کد تفصیلی»، «مشتری»، «دریافت تخصیص‌نیافته»،
 * «اعتبار حساب»، «تعهد قطعی باقی‌مانده»، «هشدار»; «مشتری» a link named by the name (the code where
 * Nosa names none) to `/finance/customer-accounts/<detail code, encoded as one segment>`; «هشدار»
 * the labels joined «، », «-» for none; the sheet's progress bar only while loading; «حسابی یافت
 * نشد.» in a `<p>` for none; the Nosa or ordinary `role="alert"` on a failure. Once there is an
 * account, the sheet's bar holds a searchbox «جستجوی نام یا کد تفصیلی» that narrows the rows and the
 * count as it is typed in; no match is «حسابی با این نام یا کد تفصیلی یافت نشد.» in a `<p>` and a
 * button «پاک کردن جستجو».
 *
 * A click anywhere on a row opens its account: the customer link's hit area is stretched over the row
 * (as on `/orders`), never a click handler on the `tr`, so the link stays the row's one control. On a
 * phone each card shows a decorative `next` arrow at its end edge.
 */
@Component({
  selector: 'app-customer-accounts-page',
  imports: [
    DataSheet,
    EmptyState,
    ErrorBanner,
    Icon,
    MatCell,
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
    RouterLink,
    RowsPaginator,
    TableSearch,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page stack">
      <app-page-header
        heading="حساب‌های مشتریان"
        description="دریافت‌ها، اعتبار و تعهدات قطعی هر مشتری، با کد تفصیلی نوسا"
      />

      <app-data-sheet
        heading="فهرست حساب‌ها"
        [count]="accountsResource.isLoading() || accountsResource.error() ? null : rows().length"
        [loading]="accountsResource.isLoading()"
        loadingLabel="در حال بارگذاری حساب‌های مشتریان"
      >
        @if (all().length > 0) {
          <app-table-search sheetSearch [label]="searchLabel" [(value)]="query" />
        }

        @if (accountsResource.isLoading()) {
          <!-- The sheet's progress bar says it. -->
        } @else if (salesDataUnavailable()) {
          <app-error-banner
            message="اطلاعات نوسا در دسترس نیست."
            detail="دریافت‌ها مستقیم از نوسا خوانده می‌شوند؛ کمی بعد دوباره تلاش کنید."
            retryLabel="تلاش دوباره"
            (retry)="accountsResource.reload()"
          />
        } @else if (accountsResource.error()) {
          <app-error-banner
            message="فهرست حساب‌های مشتریان بارگذاری نشد."
            retryLabel="تلاش دوباره"
            (retry)="accountsResource.reload()"
          />
        } @else if (all().length === 0) {
          <app-empty-state message="حسابی یافت نشد." />
        } @else if (rows().length === 0) {
          <app-empty-state
            [message]="noMatches"
            [description]="noMatchesHint"
            actionLabel="پاک کردن جستجو"
            (action)="query.set('')"
          />
        } @else {
          <table
            mat-table
            class="table--labelled-title"
            [dataSource]="paged.pageRows()"
            aria-label="حساب‌های مشتریان"
          >
            <ng-container matColumnDef="detailCode">
              <th mat-header-cell *matHeaderCellDef>کد تفصیلی</th>
              <td mat-cell *matCellDef="let account">
                <bdi class="cell-id">{{ account.detailCode }}</bdi>
              </td>
            </ng-container>

            <ng-container matColumnDef="customer">
              <th mat-header-cell *matHeaderCellDef>مشتری</th>
              <td mat-cell *matCellDef="let account">
                <a
                  class="account-link"
                  [routerLink]="['/finance/customer-accounts', account.detailCode]"
                  >{{ account.name ?? account.detailCode }}</a
                >
                <!-- A card's "opens" arrow, shown in the card layout only; decoration, taps go
                     through it to the link's stretched hit area. -->
                <mat-icon appIcon="next" class="account-chevron" />
              </td>
            </ng-container>

            <ng-container matColumnDef="unallocated">
              <th mat-header-cell *matHeaderCellDef>
                <span class="cell-end">دریافت تخصیص‌نیافته</span>
              </th>
              <td mat-cell *matCellDef="let account">
                <span class="cell-end">{{ account.unallocated | persianNumber }}</span>
              </td>
            </ng-container>

            <ng-container matColumnDef="creditBalance">
              <th mat-header-cell *matHeaderCellDef>
                <span class="cell-end">اعتبار حساب</span>
              </th>
              <td mat-cell *matCellDef="let account">
                <span class="cell-end">{{ account.creditBalance | persianNumber }}</span>
              </td>
            </ng-container>

            <ng-container matColumnDef="firmOutstanding">
              <th mat-header-cell *matHeaderCellDef>
                <span class="cell-end">تعهد قطعی باقی‌مانده</span>
              </th>
              <td mat-cell *matCellDef="let account">
                <span class="cell-end">{{ account.firmOutstanding | persianNumber }}</span>
              </td>
            </ng-container>

            <ng-container matColumnDef="flags">
              <th mat-header-cell *matHeaderCellDef>هشدار</th>
              <td mat-cell *matCellDef="let account">{{ flagsText(account) }}</td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
            <tr mat-row *matRowDef="let account; columns: displayedColumns"></tr>
          </table>
        }

        @if (!accountsResource.error()) {
          <app-rows-paginator sheetFooter [rows]="paged" />
        }
      </app-data-sheet>
    </div>
  `,
  styleUrl: './customer-accounts-page.scss',
})
export class CustomerAccountsPage {
  private readonly gateway = inject(CustomerAccountsGateway);

  protected readonly displayedColumns = DISPLAYED_COLUMNS;
  protected readonly searchLabel = ACCOUNT_SEARCH_LABEL;
  protected readonly noMatches = NO_ACCOUNT_MATCHES;
  protected readonly noMatchesHint = NO_ACCOUNT_MATCHES_HINT;

  protected readonly accountsResource = rxResource({
    stream: () => this.gateway.list(),
    defaultValue: [] as AppCustomerAccountSummary[],
  });

  /** What the search box has typed. */
  protected readonly query = signal('');

  /** Every account, or none while the list is loading or has failed. */
  protected readonly all = computed<AppCustomerAccountSummary[]>(() =>
    this.accountsResource.hasValue() ? this.accountsResource.value() : [],
  );

  /** The accounts the search leaves, all of them while it is empty. */
  protected readonly rows = computed<AppCustomerAccountSummary[]>(() => {
    const query = this.query();
    return this.all().filter((account) => matchesAccount(account, query));
  });

  /** The page of those rows the table shows; a new search starts again from the first. */
  protected readonly paged = new PagedRows(this.rows, this.query);

  protected readonly salesDataUnavailable = computed(() => {
    const error = this.accountsResource.error();
    return (
      error instanceof HttpErrorResponse &&
      error.status === 503 &&
      toProblemDetails(error)?.type === PROBLEM.salesDataUnavailable
    );
  });

  protected flagsText(account: AppCustomerAccountSummary): string {
    return accountFlagsText(account.flags);
  }
}

/** By name or detail code only — never an amount or a warning; Nosa may name no customer. */
function matchesAccount(account: AppCustomerAccountSummary, query: string): boolean {
  return (
    (account.name !== null && matchesSearch(account.name, query)) ||
    matchesSearch(account.detailCode, query)
  );
}
