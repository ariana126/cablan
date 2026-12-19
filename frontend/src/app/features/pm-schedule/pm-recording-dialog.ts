import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { applyEach, form, FormField, maxLength, submit, validate } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel, MatSuffix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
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
import { filter } from 'rxjs';

import { formatJalaliCalendarDate } from '../../core/date/calendar-date';
import { AppDailyPmTask, PmScheduleGateway } from '../../core/maintenance/pm-schedule-gateway';
import { newSubmissionId } from '../../core/qc/submission-id';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { Icon } from '../../ui/icon/icon';
import { PmStatusBadge } from '../../ui/pm-status-badge/pm-status-badge';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { operatingHoursError, parseOperatingHours } from './operating-hours';
import { PmChecklist } from './pm-checklist';
import { NOTHING_DUE, rowsOf } from './pm-scan-dialog';
import {
  PmSubmissionDialog,
  PmSubmissionDialogData,
  PmSubmissionItem,
  PmSubmissionOutcome,
} from './pm-submission-dialog';
import { NOTES_MAX_LENGTH } from './server-errors';

const COLUMNS = ['activity', 'status'];

export const NOTHING_TICKED = 'دست کم یک کار باید انتخاب شود';

export interface PmRecordingDialogData {
  /** The equipment just scanned. */
  readonly equipment: { readonly id: string; readonly name: string };
  /** Its rows of today's list as the scan read them: at least one, overdue first. */
  readonly tasks: readonly AppDailyPmTask[];
  /** Its checklist, held by the page so a pending submission outlives this dialog. */
  readonly checklist: PmChecklist;
}

/**
 * Recording PM work, reached only through a scan of the equipment's QR (issue #161): the code on
 * the machine is the proof the person stood at it, so this dialog offers that one equipment's due
 * and overdue occurrences and nothing else. Its title — exactly the equipment's name — is its
 * accessible name.
 *
 * Each row is a `mat-checkbox` named by the activity and its due date as the daily list writes it
 * («تعویض روغن ۱۴۰۵/۰۷/۰۱»), beside its status. A ticked row adds its own optional «توضیحات
 * {activity}» and «ساعت کارکرد {activity}» — a text input read by `operating-hours.ts`, refused on
 * the field on submit (nothing sent) when it is not a reading. «ثبت انجام» with nothing ticked says
 * «دست کم یک کار باید انتخاب شود»; otherwise it stacks `PmSubmissionDialog` over this one, under the
 * checklist's pending submission id or a new one.
 *
 * The rows are the checklist's (`PmChecklist.rows`, the signal form's model), so ticks, notes, hours
 * and a pending submission survive «پایان» and the next scan of the same equipment. After a sending
 * the recorded rows are unticked and today's list is read again, so what was recorded leaves the
 * dialog. It closes with whether anything was sent — by «پایان», Escape or a click outside alike;
 * open it with `disableClose: true`. The head has no close button and nothing here is named «بستن»:
 * that name is the submission dialog's sign that its answer is in.
 */
@Component({
  selector: 'app-pm-recording-dialog',
  imports: [
    DialogHead,
    FormField,
    Icon,
    MatButton,
    MatCell,
    MatCellDef,
    MatCheckbox,
    MatColumnDef,
    MatDialogActions,
    MatDialogContent,
    MatError,
    MatFormField,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatInput,
    MatLabel,
    MatRow,
    MatRowDef,
    MatSuffix,
    MatTable,
    PmStatusBadge,
    RevealFormErrors,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head
      [heading]="data.equipment.name"
      subtitle="کارهای انجام‌شده را علامت بزنید و ثبت کنید."
      [showClose]="false"
    />

    <mat-dialog-content>
      @if (tasks().length === 0) {
        <p class="checklist__empty">{{ nothingDue }}</p>
      } @else {
        <form
          class="checklist"
          [appRevealFormErrors]="checklistForm"
          novalidate
          (submit)="record(); $event.preventDefault()"
        >
          <table mat-table [dataSource]="tasks()">
            <ng-container matColumnDef="activity">
              <th mat-header-cell *matHeaderCellDef>کار</th>
              <td mat-cell *matCellDef="let task; let i = index" class="checklist__activity">
                <mat-checkbox
                  [checked]="checklist.isTicked(task.planItemId)"
                  (change)="tick(task.planItemId, $event.checked)"
                  >{{ task.activityName }}&ngsp;<span class="checklist__due">{{
                    jalaliDate(task.dueDate)
                  }}</span></mat-checkbox
                >
                @if (checklist.isTicked(task.planItemId)) {
                  <div class="checklist__fields">
                    <mat-form-field appearance="outline" subscriptSizing="dynamic">
                      <mat-label>توضیحات {{ task.activityName }}</mat-label>
                      <textarea matInput rows="2" [formField]="checklistForm[i].notes"></textarea>
                    </mat-form-field>
                    <!-- Text, not a number input: «دوازده» must reach the check to be refused. -->
                    <mat-form-field appearance="outline" subscriptSizing="dynamic">
                      <mat-label>ساعت کارکرد {{ task.activityName }}</mat-label>
                      <input
                        matInput
                        type="text"
                        inputmode="decimal"
                        autocomplete="off"
                        [formField]="checklistForm[i].operatingHours"
                      />
                      <span matTextSuffix>ساعت</span>
                      @if (
                        checklistForm[i].operatingHours().touched() &&
                        checklistForm[i].operatingHours().errors().length
                      ) {
                        <mat-error>{{
                          checklistForm[i].operatingHours().errors()[0].message
                        }}</mat-error>
                      }
                    </mat-form-field>
                  </div>
                }
              </td>
            </ng-container>
            <ng-container matColumnDef="status">
              <th mat-header-cell *matHeaderCellDef>وضعیت</th>
              <td mat-cell *matCellDef="let task">
                <app-pm-status-badge [status]="task.status" />
              </td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="columns"></tr>
            <tr
              mat-row
              *matRowDef="let row; columns: columns"
              [class.task-row--overdue]="row.status === 'overdue'"
            ></tr>
          </table>

          <div class="checklist__footer">
            @if (nothingTickedShown()) {
              <p class="checklist__error" role="alert">{{ nothingTicked }}</p>
            }
            <button matButton="outlined" type="submit">
              <mat-icon appIcon="check-circle" />
              ثبت انجام
            </button>
          </div>
        </form>
      }
    </mat-dialog-content>

    <mat-dialog-actions class="dialog-footer">
      <button matButton type="button" (click)="close()">
        <mat-icon appIcon="close" />
        پایان
      </button>
    </mat-dialog-actions>
  `,
  styleUrl: './pm-recording-dialog.scss',
})
export class PmRecordingDialog {
  protected readonly data = inject<PmRecordingDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<PmRecordingDialog, boolean>>(MatDialogRef);
  private readonly dialog = inject(MatDialog);
  private readonly schedule = inject(PmScheduleGateway);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly columns = COLUMNS;
  protected readonly jalaliDate = formatJalaliCalendarDate;
  protected readonly nothingDue = NOTHING_DUE;
  protected readonly nothingTicked = NOTHING_TICKED;
  protected readonly checklist = this.data.checklist;

  /** The equipment's rows as last read — read again after every sending. */
  protected readonly tasks = signal<readonly AppDailyPmTask[]>(this.data.tasks);
  /** Whether anything went out that may have recorded something. */
  private readonly sent = signal(false);
  /** «ثبت انجام» was pressed with nothing ticked. */
  private readonly nothingTickedPressed = signal(false);
  protected readonly nothingTickedShown = computed(
    () => this.nothingTickedPressed() && this.checklist.rows().every((row) => !row.ticked),
  );

  protected readonly checklistForm = form(this.checklist.rows, (path) => {
    applyEach(path, (row) => {
      // Also writes `maxlength` on the textarea, so it cannot be typed past the API's limit.
      maxLength(row.notes, NOTES_MAX_LENGTH);
      validate(row.operatingHours, ({ value, valueOf }) => {
        const message = valueOf(row.ticked) ? operatingHoursError(value()) : undefined;
        return message === undefined ? undefined : { kind: 'operatingHours', message };
      });
    });
  });

  constructor() {
    this.checklist.offer(this.data.tasks.map((task) => task.planItemId));
    // The stacked submission dialog takes Escape and the backdrop while it is open: both reach the
    // topmost dialog only.
    this.dialogRef
      .keydownEvents()
      .pipe(
        filter((event) => event.key === 'Escape'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.close());
    this.dialogRef
      .backdropClick()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.close());
  }

  protected tick(planItemId: string, ticked: boolean): void {
    this.checklist.tick(planItemId, ticked);
  }

  protected close(): void {
    this.dialogRef.close(this.sent());
  }

  protected record(): void {
    if (this.checklist.ticked().length === 0) {
      this.nothingTickedPressed.set(true);
      return;
    }
    void submit(this.checklistForm, async () => {
      this.openSubmission();
      return undefined;
    });
  }

  private openSubmission(): void {
    const checklist = this.checklist;
    const pending = checklist.pendingSubmissionId();
    // The same rows sent before without an answer go again under the same id, so nothing already
    // recorded is recorded twice; anything else is a new submission.
    const submissionId = pending ?? newSubmissionId();
    const tasks = this.tasks();
    const items: PmSubmissionItem[] = checklist.ticked().map((row) => {
      const task = tasks.find((each) => each.planItemId === row.planItemId);
      return {
        planItemId: row.planItemId,
        activityName: task?.activityName ?? '',
        dueDate: task?.dueDate ?? '',
        notes: row.notes,
        // Valid by now (the form stops the submit otherwise), so never `undefined`.
        operatingHours: parseOperatingHours(row.operatingHours) ?? null,
      };
    });
    this.dialog
      .open<PmSubmissionDialog, PmSubmissionDialogData, PmSubmissionOutcome>(PmSubmissionDialog, {
        data: {
          equipment: this.data.equipment,
          items,
          submissionId,
          resumed: pending !== undefined,
        },
        // Every way out goes through the dialog, which closes with what it sent and recorded.
        disableClose: true,
      })
      .afterClosed()
      .subscribe((outcome) => {
        if (outcome === undefined || !outcome.sent) {
          return;
        }
        if (outcome.settled) {
          checklist.release();
        } else {
          checklist.hold(submissionId);
        }
        checklist.clear(outcome.recorded);
        this.sent.set(true);
        this.readAgain();
      });
  }

  /** What was recorded leaves today's list; unread, the rows shown stay as they were. */
  private readAgain(): void {
    this.schedule
      .daily()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (today) => {
          const tasks = rowsOf(today, this.data.equipment.id);
          this.checklist.offer(tasks.map((task) => task.planItemId));
          this.tasks.set(tasks);
        },
        error: () => undefined,
      });
  }
}
