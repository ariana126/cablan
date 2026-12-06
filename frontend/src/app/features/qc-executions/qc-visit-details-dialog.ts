import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogContent } from '@angular/material/dialog';

import { AppQcDashboardVisit } from '../../core/qc/qc-executions-gateway';
import { formatQcGap } from '../../core/qc/qc-interval';
import { qcTime } from '../../core/qc/qc-time';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { QcVisitActivities } from './qc-visit-activities';

export interface QcVisitDetailsDialogData {
  readonly visit: AppQcDashboardVisit;
}

/**
 * One visit in full (issue #145), read off the dashboard's answer (no request): when, by whom, its
 * tracking number, the gap since the equipment's previous visit in the range, and every activity
 * recorded in it with its notes. Opened from the visits list and from a timeline mark.
 */
@Component({
  selector: 'app-qc-visit-details-dialog',
  host: { class: 'qc-dialog--narrow' },
  imports: [DialogHead, MatDialogContent, QcVisitActivities],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head heading="جزئیات بازدید" [subtitle]="visit.equipmentName" />
    <!-- Focusable: a visit's notes can make it scroll, and nothing else in it takes focus. -->
    <mat-dialog-content tabindex="0" class="stack stack--tight">
      <dl class="qc-figures">
        <div>
          <dt>زمان بازدید</dt>
          <dd>{{ performedAt }}</dd>
        </div>
        <div>
          <dt>بازرس</dt>
          <dd>{{ visit.performedByName }}</dd>
        </div>
        <div>
          <dt>شماره ردیابی</dt>
          <dd class="cell-id">{{ visit.trackingNumber }}</dd>
        </div>
        <div>
          <dt>فاصله از بازدید قبلی تجهیز</dt>
          <dd [class.qc-none]="visit.minutesSincePreviousVisit === null">{{ gap }}</dd>
        </div>
      </dl>
      <section class="qc-section stack stack--tight" aria-labelledby="qc-visit-activities-title">
        <h3 class="qc-section__title" id="qc-visit-activities-title">فعالیت‌های این بازدید</h3>
        <app-qc-visit-activities [executions]="visit.executions" />
      </section>
    </mat-dialog-content>
  `,
  styleUrl: './qc-dashboard-dialog.scss',
})
export class QcVisitDetailsDialog {
  protected readonly visit = inject<QcVisitDetailsDialogData>(MAT_DIALOG_DATA).visit;
  protected readonly performedAt = qcTime(this.visit.performedAt);
  protected readonly gap = formatQcGap(this.visit.minutesSincePreviousVisit);
}
