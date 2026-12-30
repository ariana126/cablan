import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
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
import { AppQcDashboardIssue } from '../../core/qc/qc-executions-gateway';
import { qcTime } from '../../core/qc/qc-time';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { SortValue, TableView } from './table-view';

const COLUMNS = ['equipment', 'activity', 'inspector', 'performedAt', 'trackingNumber', 'notes'];

const sortValue = (row: AppQcDashboardIssue, column: string): SortValue => {
  switch (column) {
    case 'equipment':
      return row.equipmentName;
    case 'activity':
      return row.activityName;
    case 'inspector':
      return row.performedByName;
    case 'performedAt':
      return row.performedAt;
    default:
      return row.trackingNumber;
  }
};

/**
 * «ایرادهای گزارش‌شده»: every record in the range marked «ایراد داشت», newest first, with what the
 * inspector wrote (line breaks kept). Sortable and paged; shown plainly, in no warning colour.
 */
@Component({
  selector: 'app-qc-issues-sheet',
  imports: [
    DataSheet,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatPaginator,
    MatRow,
    MatRowDef,
    MatSort,
    MatSortHeader,
    MatTable,
  ],
  providers: [{ provide: MatPaginatorIntl, useClass: PersianPaginatorIntl }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-data-sheet heading="ایرادهای گزارش‌شده" [count]="issues().length">
      <table
        mat-table
        matSort
        aria-label="ایرادهای گزارش‌شده"
        [dataSource]="view.pageRows()"
        (matSortChange)="view.onSort($event)"
      >
        <ng-container matColumnDef="equipment">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>تجهیز</th>
          <td mat-cell *matCellDef="let row" class="qc-sheet__name">{{ row.equipmentName }}</td>
        </ng-container>
        <ng-container matColumnDef="activity">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>فعالیت</th>
          <td mat-cell *matCellDef="let row">{{ row.activityName }}</td>
        </ng-container>
        <ng-container matColumnDef="inspector">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>بازرس</th>
          <td mat-cell *matCellDef="let row">{{ row.performedByName }}</td>
        </ng-container>
        <ng-container matColumnDef="performedAt">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>زمان ثبت</th>
          <td mat-cell *matCellDef="let row" class="qc-sheet__nowrap">
            {{ time(row.performedAt) }}
          </td>
        </ng-container>
        <ng-container matColumnDef="trackingNumber">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>شماره ردیابی</th>
          <td mat-cell *matCellDef="let row" class="cell-id">{{ row.trackingNumber }}</td>
        </ng-container>
        <ng-container matColumnDef="notes">
          <th mat-header-cell *matHeaderCellDef>توضیحات</th>
          <td mat-cell *matCellDef="let row">
            <span class="qc-issues__notes">{{ row.notes }}</span>
          </td>
        </ng-container>
        <tr mat-header-row *matHeaderRowDef="columns"></tr>
        <tr mat-row *matRowDef="let row; columns: columns"></tr>
      </table>
      @if (issues().length === 0) {
        <p class="qc-sheet__empty">در این بازه ایرادی گزارش نشده است.</p>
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
  styleUrls: ['./qc-dashboard-sheet.scss', './qc-issues-sheet.scss'],
})
export class QcIssuesSheet {
  /** Newest first, as the API sends them. */
  readonly issues = input.required<readonly AppQcDashboardIssue[]>();

  protected readonly columns = COLUMNS;
  protected readonly time = qcTime;
  protected readonly view = new TableView(
    computed(() => this.issues()),
    sortValue,
  );
}
