import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogContent } from '@angular/material/dialog';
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
import {
  AppQcDashboardActivity,
  AppQcDashboardEquipment,
  AppQcDashboardVisit,
} from '../../core/qc/qc-executions-gateway';
import { formatQcGap } from '../../core/qc/qc-interval';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { StackedTable } from '../../ui/stacked-table/stacked-table';
import { lastVisitLabel, sinceLastVisitLabel } from './qc-dashboard-labels';
import { QcVisitTimeline, TimelineVisit } from './qc-visit-timeline';
import { TableView } from './table-view';

export interface QcEquipmentDetailsDialogData {
  readonly equipment: AppQcDashboardEquipment;
  /** The dashboard's visits, newest first; the dialog keeps this equipment's. */
  readonly visits: readonly AppQcDashboardVisit[];
  /** Whether the range ends now (a preset) — how the time since the last visit is worded. */
  readonly rangeIsPreset: boolean;
}

const ACTIVITY_COLUMNS = ['activity', 'count', 'last', 'average', 'max'];

/**
 * One equipment's inspection in the range (issue #145), read off the dashboard's answer: its
 * figures; «تناوب به تفکیک فعالیت» — each activity's count, last record and average and longest
 * gap; and «مراجعات در بازه» — its visits newest first, each with the gap to the one before, the
 * inspector, the tracking number and the activities with their notes.
 */
@Component({
  selector: 'app-qc-equipment-details-dialog',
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
    MatPaginator,
    MatRow,
    MatRowDef,
    MatSort,
    MatSortHeader,
    MatTable,
    PersianNumberPipe,
    QcVisitTimeline,
    StackedTable,
  ],
  providers: [{ provide: MatPaginatorIntl, useClass: PersianPaginatorIntl }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head
      [heading]="equipment.equipmentName"
      subtitle="تناوب بازرسی و مراجعات تجهیز در بازه انتخابی"
    />
    <mat-dialog-content tabindex="0" class="stack">
      <dl class="qc-figures">
        <div>
          <dt>بازدیدها</dt>
          <dd>{{ equipment.visitCount | persianNumber }}</dd>
        </div>
        <div>
          <dt>فعالیت‌ها</dt>
          <dd>{{ equipment.activityCount | persianNumber }}</dd>
        </div>
        <div>
          <dt>آخرین بازدید</dt>
          <dd [class.qc-none]="equipment.lastVisitAt === null">{{ lastVisit }}</dd>
        </div>
        @if (since !== null) {
          <div>
            <dt>زمان از آخرین بازدید</dt>
            <dd>{{ since }}</dd>
          </div>
        }
        <div>
          <dt>میانگین فاصله بازدیدها</dt>
          <dd [class.qc-none]="equipment.averageIntervalMinutes === null">
            {{ gap(equipment.averageIntervalMinutes) }}
          </dd>
        </div>
        <div>
          <dt>بیشترین فاصله بازدیدها</dt>
          <dd [class.qc-none]="equipment.maxIntervalMinutes === null">
            {{ gap(equipment.maxIntervalMinutes) }}
          </dd>
        </div>
        <div>
          <dt>آخرین بازرس</dt>
          <dd [class.qc-none]="equipment.lastInspectorName === null">
            {{ equipment.lastInspectorName ?? '—' }}
          </dd>
        </div>
      </dl>

      <section class="qc-section stack stack--tight" aria-labelledby="qc-equipment-activities">
        <h3 class="qc-section__title" id="qc-equipment-activities">تناوب به تفکیک فعالیت</h3>
        <div class="qc-section__table" appStackedTable>
          <table
            mat-table
            matSort
            aria-labelledby="qc-equipment-activities"
            [dataSource]="activities.pageRows()"
            (matSortChange)="activities.onSort($event)"
          >
            <ng-container matColumnDef="activity">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>فعالیت</th>
              <td mat-cell *matCellDef="let row">{{ row.activityName }}</td>
            </ng-container>
            <ng-container matColumnDef="count">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>
                <span class="cell-end">دفعات ثبت</span>
              </th>
              <td mat-cell *matCellDef="let row">
                <span class="cell-end">{{ row.count | persianNumber }}</span>
              </td>
            </ng-container>
            <ng-container matColumnDef="last">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>آخرین ثبت</th>
              <td mat-cell *matCellDef="let row" [class.qc-none]="row.lastPerformedAt === null">
                {{ lastVisitLabel(row.lastPerformedAt) }}
              </td>
            </ng-container>
            <ng-container matColumnDef="average">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>میانگین فاصله</th>
              <td
                mat-cell
                *matCellDef="let row"
                [class.qc-none]="row.averageIntervalMinutes === null"
              >
                {{ gap(row.averageIntervalMinutes) }}
              </td>
            </ng-container>
            <ng-container matColumnDef="max">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>بیشترین فاصله</th>
              <td mat-cell *matCellDef="let row" [class.qc-none]="row.maxIntervalMinutes === null">
                {{ gap(row.maxIntervalMinutes) }}
              </td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="activityColumns"></tr>
            <tr mat-row *matRowDef="let row; columns: activityColumns"></tr>
          </table>
        </div>
        @if (equipment.activities.length === 0) {
          <p class="qc-none">فعالیتی برای این تجهیز در این بازه نیست.</p>
        }
        @if (activities.paged()) {
          <mat-paginator
            [length]="activities.rows().length"
            [pageIndex]="activities.pageIndex()"
            [pageSize]="activities.pageSize()"
            [pageSizeOptions]="activities.pageSizes"
            (page)="activities.onPage($event)"
          />
        }
      </section>

      <section class="qc-section stack stack--tight" aria-labelledby="qc-equipment-visits">
        <h3 class="qc-section__title" id="qc-equipment-visits">مراجعات در بازه</h3>
        <app-qc-visit-timeline [visits]="visits" party="inspector" />
      </section>
    </mat-dialog-content>
  `,
  styleUrl: './qc-dashboard-dialog.scss',
})
export class QcEquipmentDetailsDialog {
  private readonly data = inject<QcEquipmentDetailsDialogData>(MAT_DIALOG_DATA);

  protected readonly equipment = this.data.equipment;
  protected readonly activityColumns = ACTIVITY_COLUMNS;
  protected readonly gap = formatQcGap;
  protected readonly lastVisitLabel = lastVisitLabel;
  protected readonly lastVisit = lastVisitLabel(this.equipment.lastVisitAt);
  protected readonly since =
    this.equipment.minutesSinceLastVisit === null
      ? null
      : sinceLastVisitLabel(this.equipment.minutesSinceLastVisit, this.data.rangeIsPreset);

  protected readonly visits: readonly TimelineVisit[] = this.data.visits
    .filter((visit) => visit.equipmentId === this.equipment.equipmentId)
    .map((visit) => ({ visit, gapMinutes: visit.minutesSincePreviousVisit }));

  protected readonly activities = new TableView<AppQcDashboardActivity>(
    signal(this.equipment.activities),
    (row, column) => {
      switch (column) {
        case 'activity':
          return row.activityName;
        case 'count':
          return row.count;
        case 'last':
          return row.lastPerformedAt;
        case 'average':
          return row.averageIntervalMinutes;
        default:
          return row.maxIntervalMinutes;
      }
    },
  );
}
