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
import { AppQcDashboard, AppQcDashboardInspector } from '../../core/qc/qc-executions-gateway';
import { qcTime } from '../../core/qc/qc-time';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { Icon } from '../../ui/icon/icon';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import {
  QcInspectorDetailsDialog,
  QcInspectorDetailsDialogData,
} from './qc-inspector-details-dialog';
import { SortValue, TableView } from './table-view';

const COLUMNS = ['inspector', 'equipment', 'visits', 'activities', 'first', 'last', 'actions'];

const sortValue = (row: AppQcDashboardInspector, column: string): SortValue => {
  switch (column) {
    case 'inspector':
      return row.performedByName;
    case 'equipment':
      return row.equipmentCount;
    case 'visits':
      return row.visitCount;
    case 'activities':
      return row.activityCount;
    case 'first':
      return row.firstVisitAt;
    default:
      return row.lastVisitAt;
  }
};

/**
 * «پایش بازرسین» (issue #145): each inspector with a visit in the range — distinct equipment,
 * visits, activities, and their first and last visit. Sortable and paged; «جزئیات» opens what they
 * did, derived from the dashboard's visits.
 */
@Component({
  selector: 'app-qc-inspectors-sheet',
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
    <app-data-sheet heading="پایش بازرسین" [count]="dashboard().inspectors.length">
      <table
        mat-table
        matSort
        aria-label="پایش بازرسین"
        [dataSource]="view.pageRows()"
        (matSortChange)="view.onSort($event)"
      >
        <ng-container matColumnDef="inspector">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>بازرس</th>
          <td mat-cell *matCellDef="let row" class="qc-sheet__name">{{ row.performedByName }}</td>
        </ng-container>
        <ng-container matColumnDef="equipment">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>
            <span class="cell-end">تجهیزات</span>
          </th>
          <td mat-cell *matCellDef="let row">
            <span class="cell-end">{{ row.equipmentCount | persianNumber }}</span>
          </td>
        </ng-container>
        <ng-container matColumnDef="visits">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>
            <span class="cell-end">بازدیدها</span>
          </th>
          <td mat-cell *matCellDef="let row">
            <span class="cell-end">{{ row.visitCount | persianNumber }}</span>
          </td>
        </ng-container>
        <ng-container matColumnDef="activities">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>
            <span class="cell-end">فعالیت‌ها</span>
          </th>
          <td mat-cell *matCellDef="let row">
            <span class="cell-end">{{ row.activityCount | persianNumber }}</span>
          </td>
        </ng-container>
        <ng-container matColumnDef="first">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>اولین بازدید در بازه</th>
          <td mat-cell *matCellDef="let row" class="qc-sheet__nowrap">
            {{ time(row.firstVisitAt) }}
          </td>
        </ng-container>
        <ng-container matColumnDef="last">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>آخرین بازدید در بازه</th>
          <td mat-cell *matCellDef="let row" class="qc-sheet__nowrap">
            {{ time(row.lastVisitAt) }}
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
                [attr.aria-label]="'جزئیات ' + row.performedByName"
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
      @if (dashboard().inspectors.length === 0) {
        <p class="qc-sheet__empty">در این بازه بازرسی ثبتی ندارد.</p>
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
export class QcInspectorsSheet {
  private readonly dialog = inject(MatDialog);

  readonly dashboard = input.required<AppQcDashboard>();

  protected readonly columns = COLUMNS;
  protected readonly time = qcTime;
  protected readonly view = new TableView(
    computed(() => this.dashboard().inspectors),
    sortValue,
  );

  protected openDetails(inspector: AppQcDashboardInspector): void {
    this.dialog.open<QcInspectorDetailsDialog, QcInspectorDetailsDialogData>(
      QcInspectorDetailsDialog,
      { panelClass: 'dialog--wide', data: { inspector, visits: this.dashboard().visits } },
    );
  }
}
