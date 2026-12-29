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
import { AppQcDashboardInspector, AppQcDashboardVisit } from '../../core/qc/qc-executions-gateway';
import { qcTime } from '../../core/qc/qc-time';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { StackedTable } from '../../ui/stacked-table/stacked-table';
import { InspectorActivity, InspectorEquipment, inspectorProfile } from './qc-inspector-profile';
import { QcVisitTimeline, TimelineVisit } from './qc-visit-timeline';
import { TableView } from './table-view';

export interface QcInspectorDetailsDialogData {
  readonly inspector: AppQcDashboardInspector;
  /** The dashboard's visits, newest first; the dialog derives this inspector's work from them. */
  readonly visits: readonly AppQcDashboardVisit[];
}

const EQUIPMENT_COLUMNS = ['equipment', 'visits', 'activities', 'last'];
const ACTIVITY_COLUMNS = ['activity', 'count'];

/**
 * One inspector's work in the range (issue #145), derived in the browser from the dashboard's
 * visits (`inspectorProfile`): the equipment inspected with visit and activity counts, the kinds of
 * activity and how often, the tracking numbers, and the visits newest first with the gap since the
 * inspector's own previous one.
 */
@Component({
  selector: 'app-qc-inspector-details-dialog',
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
      [heading]="inspector.performedByName"
      subtitle="فعالیت‌های ثبت‌شده بازرس در بازه انتخابی"
    />
    <mat-dialog-content tabindex="0" class="stack">
      <dl class="qc-figures">
        <div>
          <dt>بازدیدها</dt>
          <dd>{{ inspector.visitCount | persianNumber }}</dd>
        </div>
        <div>
          <dt>فعالیت‌ها</dt>
          <dd>{{ inspector.activityCount | persianNumber }}</dd>
        </div>
        <div>
          <dt>تجهیزات بازدیدشده</dt>
          <dd>{{ inspector.equipmentCount | persianNumber }}</dd>
        </div>
        <div>
          <dt>اولین بازدید</dt>
          <dd>{{ time(inspector.firstVisitAt) }}</dd>
        </div>
        <div>
          <dt>آخرین بازدید</dt>
          <dd>{{ time(inspector.lastVisitAt) }}</dd>
        </div>
      </dl>

      <section class="qc-section stack stack--tight" aria-labelledby="qc-inspector-equipment">
        <h3 class="qc-section__title" id="qc-inspector-equipment">تجهیزات بازدیدشده</h3>
        <div class="qc-section__table" appStackedTable>
          <table
            mat-table
            matSort
            aria-labelledby="qc-inspector-equipment"
            [dataSource]="equipment.pageRows()"
            (matSortChange)="equipment.onSort($event)"
          >
            <ng-container matColumnDef="equipment">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>تجهیز</th>
              <td mat-cell *matCellDef="let row">{{ row.equipmentName }}</td>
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
            <ng-container matColumnDef="last">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>آخرین بازدید</th>
              <td mat-cell *matCellDef="let row">{{ time(row.lastVisitAt) }}</td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="equipmentColumns"></tr>
            <tr mat-row *matRowDef="let row; columns: equipmentColumns"></tr>
          </table>
        </div>
        @if (equipment.paged()) {
          <mat-paginator
            [length]="equipment.rows().length"
            [pageIndex]="equipment.pageIndex()"
            [pageSize]="equipment.pageSize()"
            [pageSizeOptions]="equipment.pageSizes"
            (page)="equipment.onPage($event)"
          />
        }
      </section>

      <section class="qc-section stack stack--tight" aria-labelledby="qc-inspector-activities">
        <h3 class="qc-section__title" id="qc-inspector-activities">فعالیت‌های ثبت‌شده</h3>
        <div class="qc-section__table" appStackedTable>
          <table
            mat-table
            matSort
            aria-labelledby="qc-inspector-activities"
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
            <tr mat-header-row *matHeaderRowDef="activityColumns"></tr>
            <tr mat-row *matRowDef="let row; columns: activityColumns"></tr>
          </table>
        </div>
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

      <section class="qc-section stack stack--tight" aria-labelledby="qc-inspector-tracking">
        <h3 class="qc-section__title" id="qc-inspector-tracking">شماره‌های ردیابی</h3>
        <ul class="qc-tracking-numbers" aria-labelledby="qc-inspector-tracking">
          @for (trackingNumber of profile.trackingNumbers; track trackingNumber) {
            <li class="cell-id">{{ trackingNumber }}</li>
          }
        </ul>
      </section>

      <section class="qc-section stack stack--tight" aria-labelledby="qc-inspector-visits">
        <h3 class="qc-section__title" id="qc-inspector-visits">مراجعات به ترتیب زمان</h3>
        <app-qc-visit-timeline
          [visits]="visits"
          party="equipment"
          gapLabel="فاصله از بازدید قبلی بازرس"
        />
      </section>
    </mat-dialog-content>
  `,
  styleUrl: './qc-dashboard-dialog.scss',
})
export class QcInspectorDetailsDialog {
  private readonly data = inject<QcInspectorDetailsDialogData>(MAT_DIALOG_DATA);

  protected readonly inspector = this.data.inspector;
  protected readonly profile = inspectorProfile(this.data.visits, this.inspector.performedById);
  protected readonly equipmentColumns = EQUIPMENT_COLUMNS;
  protected readonly activityColumns = ACTIVITY_COLUMNS;
  protected readonly time = qcTime;

  protected readonly visits: readonly TimelineVisit[] = this.profile.visits.map(
    ({ visit, minutesSincePrevious }) => ({ visit, gapMinutes: minutesSincePrevious }),
  );

  protected readonly equipment = new TableView<InspectorEquipment>(
    signal(this.profile.equipment),
    (row, column) => {
      switch (column) {
        case 'equipment':
          return row.equipmentName;
        case 'visits':
          return row.visitCount;
        case 'activities':
          return row.activityCount;
        default:
          return row.lastVisitAt;
      }
    },
  );

  protected readonly activities = new TableView<InspectorActivity>(
    signal(this.profile.activities),
    (row, column) => (column === 'activity' ? row.activityName : row.count),
  );
}
