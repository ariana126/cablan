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
import { AppQcDashboard, AppQcDashboardEquipment } from '../../core/qc/qc-executions-gateway';
import { formatQcGap } from '../../core/qc/qc-interval';
import { qcTime } from '../../core/qc/qc-time';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { Icon } from '../../ui/icon/icon';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { NO_VISIT_IN_RANGE, sinceLastVisitLabel } from './qc-dashboard-labels';
import {
  QcEquipmentDetailsDialog,
  QcEquipmentDetailsDialogData,
} from './qc-equipment-details-dialog';
import { SortValue, TableView } from './table-view';

const COLUMNS = [
  'equipment',
  'visits',
  'activities',
  'lastVisit',
  'average',
  'max',
  'lastInspector',
  'actions',
];

const sortValue = (row: AppQcDashboardEquipment, column: string): SortValue => {
  switch (column) {
    case 'equipment':
      return row.equipmentName;
    case 'visits':
      return row.visitCount;
    case 'activities':
      return row.activityCount;
    case 'lastVisit':
      return row.lastVisitAt;
    case 'average':
      return row.averageIntervalMinutes;
    case 'max':
      return row.maxIntervalMinutes;
    default:
      return row.lastInspectorName;
  }
};

/**
 * «پایش تجهیزات» (issue #145): every listed equipment — its visits and activities in the range, its
 * last visit and how long before the range's end, the average and longest gap between visits, and
 * who inspected it last. One with no visit says «بدون ثبت در این بازه» as a neutral tag; nothing
 * here judges a gap. Sortable and paged in the browser; «جزئیات» opens the equipment's timeline.
 */
@Component({
  selector: 'app-qc-equipment-sheet',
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
    <app-data-sheet heading="پایش تجهیزات" [count]="dashboard().equipment.length">
      <p sheetChips class="qc-sheet__note">
        تناوب واقعی مراجعات ثبت‌شده به هر تجهیز. نبود ثبت یا فاصله طولانی به تنهایی به معنی کم‌کاری
        نیست.
      </p>
      <table
        mat-table
        matSort
        aria-label="پایش تجهیزات"
        [dataSource]="view.pageRows()"
        (matSortChange)="view.onSort($event)"
      >
        <ng-container matColumnDef="equipment">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>تجهیز</th>
          <td mat-cell *matCellDef="let row" class="qc-sheet__name">
            {{ row.equipmentName }}
            @if (row.retired) {
              <span class="qc-sheet__retired">(کنار گذاشته شده)</span>
            }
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
        <ng-container matColumnDef="lastVisit">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>آخرین بازدید</th>
          <td mat-cell *matCellDef="let row">
            @if (row.lastVisitAt === null) {
              <span class="qc-sheet__no-visit">{{ noVisit }}</span>
            } @else {
              <span class="qc-sheet__when">{{ time(row.lastVisitAt) }}</span>
              @if (row.minutesSinceLastVisit !== null) {
                &ngsp;<span class="qc-sheet__since">{{
                  since(row.minutesSinceLastVisit, rangeIsPreset())
                }}</span>
              }
            }
          </td>
        </ng-container>
        <ng-container matColumnDef="average">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>میانگین فاصله</th>
          <td
            mat-cell
            *matCellDef="let row"
            class="qc-sheet__nowrap"
            [class.qc-sheet__none]="row.averageIntervalMinutes === null"
          >
            {{ gap(row.averageIntervalMinutes) }}
          </td>
        </ng-container>
        <ng-container matColumnDef="max">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>بیشترین فاصله</th>
          <td
            mat-cell
            *matCellDef="let row"
            class="qc-sheet__nowrap"
            [class.qc-sheet__none]="row.maxIntervalMinutes === null"
          >
            {{ gap(row.maxIntervalMinutes) }}
          </td>
        </ng-container>
        <ng-container matColumnDef="lastInspector">
          <th mat-header-cell *matHeaderCellDef mat-sort-header>آخرین بازرس</th>
          <td
            mat-cell
            *matCellDef="let row"
            [class.qc-sheet__none]="row.lastInspectorName === null"
          >
            {{ row.lastInspectorName ?? '—' }}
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
                [attr.aria-label]="'جزئیات ' + row.equipmentName"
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
      @if (dashboard().equipment.length === 0) {
        <p class="qc-sheet__empty">تجهیزی با این فیلترها یافت نشد.</p>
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
export class QcEquipmentSheet {
  private readonly dialog = inject(MatDialog);

  readonly dashboard = input.required<AppQcDashboard>();
  /** Whether the range ends now — how the time since the last visit is worded. */
  readonly rangeIsPreset = input.required<boolean>();

  protected readonly columns = COLUMNS;
  protected readonly noVisit = NO_VISIT_IN_RANGE;
  protected readonly time = qcTime;
  protected readonly gap = formatQcGap;
  protected readonly since = sinceLastVisitLabel;
  protected readonly view = new TableView(
    computed(() => this.dashboard().equipment),
    sortValue,
  );

  protected openDetails(equipment: AppQcDashboardEquipment): void {
    this.dialog.open<QcEquipmentDetailsDialog, QcEquipmentDetailsDialogData>(
      QcEquipmentDetailsDialog,
      {
        // Material caps a dialog at 560px, which would fold the activity table into cards.
        panelClass: 'dialog--wide',
        data: {
          equipment,
          visits: this.dashboard().visits,
          rangeIsPreset: this.rangeIsPreset(),
        },
      },
    );
  }
}
