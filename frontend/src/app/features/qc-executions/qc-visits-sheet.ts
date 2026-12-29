import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatPaginator, MatPaginatorIntl } from '@angular/material/paginator';
import { MatSort, MatSortHeader } from '@angular/material/sort';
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

import { PersianPaginatorIntl } from '../../core/material/persian-paginator-intl';
import { AppQcDashboardVisit } from '../../core/qc/qc-executions-gateway';
import { qcTime } from '../../core/qc/qc-time';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { Icon } from '../../ui/icon/icon';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { QcVisitDetailsDialog, QcVisitDetailsDialogData } from './qc-visit-details-dialog';
import { SortValue, TableView } from './table-view';

const COLUMNS = [
  'performedAt',
  'equipment',
  'inspector',
  'trackingNumber',
  'activities',
  'actions',
];

const sortValue = (row: AppQcDashboardVisit, column: string): SortValue => {
  switch (column) {
    case 'performedAt':
      return row.performedAt;
    case 'equipment':
      return row.equipmentName;
    case 'inspector':
      return row.performedByName;
    case 'trackingNumber':
      return row.trackingNumber;
    default:
      return row.executions.length;
  }
};

/**
 * «آخرین بازدیدها» (issue #145): every visit in the range, newest first — one submission (or one
 * record made on its own) per row. Sortable and paged; «جزئیات» opens its activities and notes.
 */
@Component({
  selector: 'app-qc-visits-sheet',
  imports: [
    DataSheet,
    Icon,
    MatButton,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatPaginator,
    MatRow,
    MatRowDef,
    MatSort,
    MatSortHeader,
    MatTable,
    PersianNumberPipe,
  ],
  providers: [{ provide: MatPaginatorIntl, useClass: PersianPaginatorIntl }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-data-sheet heading="آخرین بازدیدها" [count]="visits().length">
      <p sheetChips class="qc-sheet__note">هر ردیف یک ثبت گروهی بازرسی است.</p>
      <table
        mat-table
        matSort
        class="table--labelled-title"
        aria-label="آخرین بازدیدها"
        [dataSource]="view.pageRows()"
        (matSortChange)="view.onSort($event)"
      >
        <ng-container matColumnDef="performedAt">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>زمان بازدید</th>
          <td mat-cell *matCellDef="let row" class="qc-sheet__nowrap">
            {{ time(row.performedAt) }}
          </td>
        </ng-container>
        <ng-container matColumnDef="equipment">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>تجهیز</th>
          <td mat-cell *matCellDef="let row">{{ row.equipmentName }}</td>
        </ng-container>
        <ng-container matColumnDef="inspector">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>بازرس</th>
          <td mat-cell *matCellDef="let row">{{ row.performedByName }}</td>
        </ng-container>
        <ng-container matColumnDef="trackingNumber">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>شماره ردیابی</th>
          <td mat-cell *matCellDef="let row" class="cell-id">{{ row.trackingNumber }}</td>
        </ng-container>
        <ng-container matColumnDef="activities">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>
            <span class="cell-end">فعالیت‌ها</span>
          </th>
          <td mat-cell *matCellDef="let row">
            <span class="cell-end">{{ row.executions.length | persianNumber }}</span>
          </td>
        </ng-container>
        <ng-container matColumnDef="actions" stickyEnd>
          <th mat-header-cell *matHeaderCellDef>
            <span class="visually-hidden">عملیات</span>
          </th>
          <td mat-cell *matCellDef="let row">
            <div class="cell-actions">
              <button
                matButton
                class="button--small"
                type="button"
                [attr.aria-label]="
                  'جزئیات بازدید ' + row.equipmentName + ' ' + time(row.performedAt)
                "
                (click)="openDetails(row)"
              >
                <mat-icon appIcon="details" />جزئیات
              </button>
            </div>
          </td>
        </ng-container>
        <tr mat-header-row *matHeaderRowDef="columns"></tr>
        <tr mat-row *matRowDef="let row; columns: columns"></tr>
      </table>
      @if (visits().length === 0) {
        <p class="qc-sheet__empty">بازدیدی با این فیلترها یافت نشد.</p>
      }
      @if (view.paged()) {
        <mat-paginator
          sheetFooter
          [length]="view.rows().length"
          [pageIndex]="view.pageIndex()"
          [pageSize]="view.pageSize()"
          [pageSizeOptions]="view.pageSizes"
          (page)="view.onPage($event)"
        />
      }
    </app-data-sheet>
  `,
  styleUrl: './qc-dashboard-sheet.scss',
})
export class QcVisitsSheet {
  private readonly dialog = inject(MatDialog);

  /** Newest first, as the API sends them. */
  readonly visits = input.required<readonly AppQcDashboardVisit[]>();

  protected readonly columns = COLUMNS;
  protected readonly time = qcTime;
  protected readonly view = new TableView(
    computed(() => this.visits()),
    sortValue,
  );

  protected openDetails(visit: AppQcDashboardVisit): void {
    this.dialog.open<QcVisitDetailsDialog, QcVisitDetailsDialogData>(QcVisitDetailsDialog, {
      data: { visit },
    });
  }
}
