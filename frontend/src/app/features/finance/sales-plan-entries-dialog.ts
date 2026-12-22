import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogContent, MatDialogRef } from '@angular/material/dialog';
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
import { NavigationStart, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';

import { formatJalaliCalendarDate } from '../../core/date/calendar-date';
import { AppSalesPlanEntry } from '../../core/finance/sales-plan-gateway';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { PagedRows } from '../../ui/paged-rows/paged-rows';
import { RowsPaginator } from '../../ui/paged-rows/rows-paginator';
import { StackedTable } from '../../ui/stacked-table/stacked-table';
import { chequeStateLabel } from './account-labels';
import {
  entriesTotal,
  figureText,
  NO_FIGURE,
  planCustomerText,
  recordLink,
} from './sales-plan-labels';

export interface SalesPlanEntriesDialogData {
  /** «چک‌های دریافتی · بهمن ۱۴۰۵» (`figureTitle`). */
  readonly title: string;
  readonly entries: readonly AppSalesPlanEntry[];
}

/**
 * What a figure of the sales cash plan is made of (finance area 6): its receipts, cheques or
 * obligations, each linking to where it is followed up. It asks nothing: the page hands it the
 * records that came with the figure, so its total, under the title, cannot disagree with the figure.
 *
 * A router link does not close a dialog, whose overlay outlives the page under it, so this one
 * closes itself as a navigation starts.
 */
@Component({
  selector: 'app-sales-plan-entries-dialog',
  imports: [
    DialogHead,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatDialogContent,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatRow,
    MatRowDef,
    MatTable,
    RouterLink,
    RowsPaginator,
    StackedTable,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head [heading]="data.title" [subtitle]="total" />

    <!-- Focusable, so a list taller than the dialog scrolls from the keyboard. -->
    <mat-dialog-content tabindex="0">
      <div appStackedTable>
        <table
          mat-table
          class="table--labelled-title"
          [dataSource]="paged.pageRows()"
          aria-label="جزئیات"
        >
          <ng-container matColumnDef="date">
            <th mat-header-cell *matHeaderCellDef>تاریخ</th>
            <td mat-cell *matCellDef="let entry">{{ dateText(entry) }}</td>
          </ng-container>

          <ng-container matColumnDef="customer">
            <th mat-header-cell *matHeaderCellDef>مشتری</th>
            <td mat-cell *matCellDef="let entry">{{ customerText(entry) }}</td>
          </ng-container>

          <ng-container matColumnDef="title">
            <th mat-header-cell *matHeaderCellDef>شرح</th>
            <td mat-cell *matCellDef="let entry">
              @if (linkOf(entry); as link) {
                <a class="record-link" [routerLink]="link">{{ entry.title }}</a>
              } @else {
                {{ entry.title }}
              }
            </td>
          </ng-container>

          <ng-container matColumnDef="chequeState">
            <th mat-header-cell *matHeaderCellDef>وضعیت چک</th>
            <td mat-cell *matCellDef="let entry">{{ chequeText(entry) }}</td>
          </ng-container>

          <ng-container matColumnDef="amount">
            <th mat-header-cell *matHeaderCellDef><span class="cell-end">مبلغ</span></th>
            <td mat-cell *matCellDef="let entry">
              <span class="cell-end">{{ amountText(entry.amount) }}</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="unallocated">
            <th mat-header-cell *matHeaderCellDef><span class="cell-end">تخصیص‌نیافته</span></th>
            <td mat-cell *matCellDef="let entry">
              <span class="cell-end">{{ amountText(entry.unallocated) }}</span>
            </td>
          </ng-container>

          <tr mat-header-row *matHeaderRowDef="columns"></tr>
          <tr mat-row *matRowDef="let entry; columns: columns"></tr>
        </table>
      </div>
      <app-rows-paginator [rows]="paged" />
    </mat-dialog-content>
  `,
  styleUrl: './sales-plan-entries-dialog.scss',
})
export class SalesPlanEntriesDialog {
  protected readonly data = inject<SalesPlanEntriesDialogData>(MAT_DIALOG_DATA);

  protected readonly columns = [
    'date',
    'customer',
    'title',
    'chequeState',
    'amount',
    'unallocated',
  ];
  protected readonly total = entriesTotal(this.data.entries);
  protected readonly paged = new PagedRows(signal(this.data.entries));

  protected readonly amountText = figureText;
  protected readonly linkOf = recordLink;

  constructor() {
    const dialogRef = inject<MatDialogRef<SalesPlanEntriesDialog>>(MatDialogRef);
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationStart),
        takeUntilDestroyed(),
      )
      .subscribe(() => dialogRef.close());
  }

  protected dateText(entry: AppSalesPlanEntry): string {
    return formatJalaliCalendarDate(entry.date);
  }

  protected customerText(entry: AppSalesPlanEntry): string {
    return planCustomerText(entry.customer);
  }

  protected chequeText(entry: AppSalesPlanEntry): string {
    return entry.chequeState === null ? NO_FIGURE : chequeStateLabel(entry.chequeState);
  }
}
