import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import {
  MatAccordion,
  MatExpansionPanel,
  MatExpansionPanelDescription,
  MatExpansionPanelHeader,
  MatExpansionPanelTitle,
} from '@angular/material/expansion';
import { MatPaginator, MatPaginatorIntl } from '@angular/material/paginator';

import { PersianPaginatorIntl } from '../../core/material/persian-paginator-intl';
import { AppQcDashboardVisit } from '../../core/qc/qc-executions-gateway';
import { formatQcGap } from '../../core/qc/qc-interval';
import { qcTime } from '../../core/qc/qc-time';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { QcVisitActivities } from './qc-visit-activities';
import { TableView } from './table-view';

/** One visit on a timeline, with the whole minutes since the visit before it on that timeline. */
export interface TimelineVisit {
  readonly visit: AppQcDashboardVisit;
  readonly gapMinutes: number | null;
}

/**
 * The visits of one equipment or one inspector in the range, newest first (issue #145): an
 * accordion, one panel per visit — its time, who (or which equipment) and how many activities in
 * the header; the gap to the previous visit, the tracking number and the activities with their
 * notes inside. The newest is open. Paged like the tables, ten at a time.
 */
@Component({
  selector: 'app-qc-visit-timeline',
  imports: [
    MatAccordion,
    MatExpansionPanel,
    MatExpansionPanelDescription,
    MatExpansionPanelHeader,
    MatExpansionPanelTitle,
    MatPaginator,
    PersianNumberPipe,
    QcVisitActivities,
  ],
  providers: [{ provide: MatPaginatorIntl, useClass: PersianPaginatorIntl }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visits().length === 0) {
      <p class="visit-timeline__empty">در این بازه بازدیدی ثبت نشده است.</p>
    } @else {
      <mat-accordion class="visit-timeline" multi>
        @for (item of view.pageRows(); track item.visit.visitId; let first = $first) {
          <mat-expansion-panel [expanded]="first && view.pageIndex() === 0">
            <mat-expansion-panel-header>
              <mat-panel-title class="visit-timeline__time">{{
                time(item.visit.performedAt)
              }}</mat-panel-title>
              <mat-panel-description class="visit-timeline__who">
                <span>{{
                  party() === 'inspector' ? item.visit.performedByName : item.visit.equipmentName
                }}</span>
                <span class="visit-timeline__count"
                  >{{ item.visit.executions.length | persianNumber }} فعالیت</span
                >
              </mat-panel-description>
            </mat-expansion-panel-header>
            <div class="stack stack--tight">
              <dl class="visit-timeline__facts">
                <div>
                  <dt>{{ gapLabel() }}</dt>
                  <dd>{{ gap(item.gapMinutes) }}</dd>
                </div>
                <div>
                  <dt>شماره ردیابی</dt>
                  <dd class="cell-id">{{ item.visit.trackingNumber }}</dd>
                </div>
              </dl>
              <app-qc-visit-activities [executions]="item.visit.executions" />
            </div>
          </mat-expansion-panel>
        }
      </mat-accordion>
      @if (view.paged()) {
        <mat-paginator
          [length]="view.rows().length"
          [pageIndex]="view.pageIndex()"
          [pageSize]="view.pageSize()"
          [pageSizeOptions]="view.pageSizes"
          (page)="view.onPage($event)"
        />
      }
    }
  `,
  styleUrl: './qc-visit-timeline.scss',
})
export class QcVisitTimeline {
  readonly visits = input.required<readonly TimelineVisit[]>();
  /** What each header names besides the time: the inspector (an equipment's timeline) or the equipment. */
  readonly party = input.required<'inspector' | 'equipment'>();
  /** What the gap is measured from. */
  readonly gapLabel = input('فاصله از بازدید قبلی');

  protected readonly time = qcTime;
  protected readonly gap = formatQcGap;
  protected readonly view = new TableView<TimelineVisit>(this.visits, () => null);
}
