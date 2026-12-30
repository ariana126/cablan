import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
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

import { AppQcEquipment } from '../../core/qc/qc-equipment-gateway';
import { qcLastExecution } from '../../core/qc/qc-time';
import { newSubmissionId } from '../../core/qc/submission-id';
import { Icon } from '../../ui/icon/icon';
import { revealFirstError } from '../../ui/reveal-form-errors/reveal-form-errors';
import { StackedTable } from '../../ui/stacked-table/stacked-table';
import { QcActivityChoice } from './qc-activity-choice';
import { QcChecklist } from './qc-checklist';
import {
  QcSubmissionDialog,
  QcSubmissionDialogData,
  QcSubmissionOutcome,
} from './qc-submission-dialog';

const COLUMNS = ['activity', 'lastPerformedAt'];

/**
 * One scanned equipment's checklist, the body of `QcRecordingDialog`: the table «فعالیت» | «آخرین
 * انجام», each activity with its `QcActivityChoice`. The dialog is narrow enough that the table is
 * always stacked into a card per activity. It names no equipment itself — only that equipment is
 * offered, under the dialog's title. «ثبت انجام» opens `QcSubmissionDialog` on the chosen
 * activities, stacked over the recording dialog. With none chosen it says one must be, and with an
 * issue not described it says so under that field and focuses the first; either way nothing opens.
 *
 * The choices, notes and any pending submission live in the `checklist` it is given — the page's,
 * which outlives the dialog, so a submission whose answer never came is resumed on the next scan.
 * When the submission dialog closes, the activities it recorded go back to «بررسی نشد»; refused ones
 * keep their choice and notes to try again. `submitted` fires whenever something was sent.
 */
@Component({
  selector: 'app-qc-equipment-checklist',
  imports: [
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
    MatRow,
    MatRowDef,
    MatTable,
    QcActivityChoice,
    StackedTable,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div appStackedTable>
      <table mat-table [dataSource]="equipment().activities">
        <ng-container matColumnDef="activity">
          <th mat-header-cell *matHeaderCellDef>فعالیت</th>
          <td mat-cell *matCellDef="let activity">
            <app-qc-activity-choice
              [activityId]="activity.activityId"
              [activityName]="activity.activityName"
              [checklist]="checklist()"
              [refused]="refused().has(activity.activityId)"
              (chosen)="onChosen(activity.activityId)"
              (described)="forgetRefusal(activity.activityId)"
            />
          </td>
        </ng-container>
        <ng-container matColumnDef="lastPerformedAt">
          <th mat-header-cell *matHeaderCellDef>
            <span class="cell-end">آخرین انجام</span>
          </th>
          <td mat-cell *matCellDef="let activity">
            <span class="cell-end" [class.checklist__none]="activity.lastPerformedAt === null">{{
              lastExecution(activity.lastPerformedAt)
            }}</span>
          </td>
        </ng-container>
        <tr mat-header-row *matHeaderRowDef="columns"></tr>
        <tr mat-row *matRowDef="let row; columns: columns"></tr>
      </table>
    </div>

    <div class="checklist__footer">
      @if (nothingChosenShown()) {
        <p class="checklist__error" role="alert">دست کم یک فعالیت باید انتخاب شود.</p>
      }
      <button matButton="outlined" type="button" (click)="record()">
        <mat-icon appIcon="check-circle" />
        ثبت انجام
      </button>
    </div>
  `,
  styleUrl: './qc-equipment-checklist.scss',
})
export class QcEquipmentChecklist {
  private readonly dialog = inject(MatDialog);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly equipment = input.required<AppQcEquipment>();
  /** The equipment's choices, notes and pending submission — held by the page, not by this view. */
  readonly checklist = input.required<QcChecklist>();
  /** Something was sent: the last executions may have moved. */
  readonly submitted = output<void>();

  protected readonly columns = COLUMNS;
  protected readonly lastExecution = qcLastExecution;
  /** «ثبت انجام» was pressed with nothing chosen, and nothing has been chosen since. */
  protected readonly nothingChosenShown = signal(false);
  /** Activities whose blank notes refused «ثبت انجام», until described or chosen again. */
  protected readonly refused = signal<ReadonlySet<string>>(new Set());

  protected onChosen(activityId: string): void {
    this.nothingChosenShown.set(false);
    this.forgetRefusal(activityId);
  }

  protected forgetRefusal(activityId: string): void {
    this.refused.update((refused) => new Set([...refused].filter((id) => id !== activityId)));
  }

  protected record(): void {
    const { id, name, activities } = this.equipment();
    const checklist = this.checklist();
    const offered = activities.map((activity) => activity.activityId);
    const chosen = checklist.chosenAmong(offered);
    if (chosen.length === 0) {
      this.nothingChosenShown.set(true);
      return;
    }
    const blank = checklist.blankIssuesAmong(offered);
    if (blank.length > 0) {
      this.refused.set(new Set(blank));
      afterNextRender(() => revealFirstError(this.host.nativeElement), { injector: this.injector });
      return;
    }
    // The same activities sent before without an answer go again under the same id, so nothing
    // already recorded is recorded twice; anything else is a new submission.
    const submission = checklist.pendingSubmission(offered) ?? {
      submissionId: newSubmissionId(),
      trackingNumber: '',
    };
    const data: QcSubmissionDialogData = {
      equipment: { id, name },
      activities: chosen.map((each) => ({
        ...each,
        activityName:
          activities.find((activity) => activity.activityId === each.activityId)?.activityName ??
          '',
      })),
      submission,
    };
    this.dialog
      .open<QcSubmissionDialog, QcSubmissionDialogData, QcSubmissionOutcome>(QcSubmissionDialog, {
        data,
        // Every way out — Escape and a click outside too — goes through the dialog, which closes
        // with what it sent and recorded.
        disableClose: true,
      })
      .afterClosed()
      .subscribe((outcome) => {
        if (outcome === undefined) {
          return;
        }
        if (outcome.settled) {
          checklist.release();
        } else if (outcome.trackingNumber !== '') {
          checklist.hold(
            { submissionId: submission.submissionId, trackingNumber: outcome.trackingNumber },
            offered,
          );
        }
        if (!outcome.sent) {
          return;
        }
        checklist.clear(outcome.recorded);
        this.submitted.emit();
      });
  }
}
