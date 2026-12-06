import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { AppQcDashboardVisitExecution } from '../../core/qc/qc-executions-gateway';

/**
 * A visit's activities (issue #145): one item per record, the activity's name and its notes (line
 * breaks kept), or «بدون توضیحات». Shared by the visit details dialog and every visit timeline.
 */
@Component({
  selector: 'app-qc-visit-activities',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="visit-activities" [attr.aria-label]="label()">
      @for (execution of executions(); track execution.executionId) {
        <li class="visit-activities__item stack stack--hair">
          <!-- &ngsp; keeps a space between name and notes in the accessible text. -->
          <span class="visit-activities__name">{{ execution.activityName }}</span
          >&ngsp;<span
            class="visit-activities__notes"
            [class.visit-activities__notes--none]="!execution.notes"
            >{{ execution.notes || 'بدون توضیحات' }}</span
          >
        </li>
      }
    </ul>
  `,
  styleUrl: './qc-visit-activities.scss',
})
export class QcVisitActivities {
  readonly executions = input.required<readonly AppQcDashboardVisitExecution[]>();
  /** The list's accessible name. */
  readonly label = input('فعالیت‌های بازدید');
}
