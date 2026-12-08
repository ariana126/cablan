import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { Observable } from 'rxjs';

import { DialogHead } from '../dialog-head/dialog-head';
import { Icon } from '../icon/icon';

export interface CorrectionConfirmationDialogData {
  /** Where the record is used and that the change goes there too —
   * `correctionConfirmationMessage()`. */
  readonly message: string;
  /** What the correction affects, as one sentence, read while the dialog is open (issue #147: an
   * MI's correction, from `GET …/dependents`). Unset, the message says it all. */
  readonly impact?: Observable<string>;
}

/**
 * The System Admin's confirmation of a correction to a record other records use (issue #110),
 * stacked over the edit dialog that was refused. Its title names the dialog. «تایید» closes with
 * `true`; «انصراف», the close button and Escape with something else — and then nothing is sent.
 *
 * With an `impact`, it first says what the correction affects: a progress bar while that loads, then
 * the sentence; if it can't be read, a neutral note says so. Neither answer waits for it — the
 * sentence is advisory, and the save itself re-checks.
 */
@Component({
  selector: 'app-correction-confirmation-dialog',
  imports: [
    DialogHead,
    Icon,
    MatButton,
    MatDialogActions,
    MatDialogContent,
    MatIcon,
    MatProgressBar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head heading="اعمال در اطلاعات و سوابق مرتبط" />

    <mat-dialog-content class="stack stack--tight">
      @if (impact; as affected) {
        <div class="correction-confirmation__impact" aria-live="polite">
          @if (affected.isLoading()) {
            <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری سوابق اثرپذیر" />
          } @else if (affected.error()) {
            <p class="dialog-notice">
              <mat-icon appIcon="info" />
              <span
                >فهرست سوابقی که این اصلاح روی آن‌ها اثر می‌گذارد بارگذاری نشد. همچنان می‌توانید
                تایید یا انصراف دهید.</span
              >
            </p>
          } @else {
            <p class="correction-confirmation__message">{{ affected.value() }}</p>
          }
        </div>
      }
      <p class="correction-confirmation__message">{{ data.message }}</p>
    </mat-dialog-content>

    <mat-dialog-actions class="dialog-footer">
      <button matButton type="button" cdkFocusInitial (click)="dialogRef.close(false)">
        <mat-icon appIcon="cancel" />انصراف
      </button>
      <button matButton="filled" type="button" (click)="dialogRef.close(true)">
        <mat-icon appIcon="check" />تایید
      </button>
    </mat-dialog-actions>
  `,
  styleUrl: './correction-confirmation-dialog.scss',
})
export class CorrectionConfirmationDialog {
  protected readonly dialogRef = inject(MatDialogRef<CorrectionConfirmationDialog, boolean>);
  protected readonly data = inject<CorrectionConfirmationDialogData>(MAT_DIALOG_DATA);

  /** What the correction affects, when the opener said how to read it. */
  protected readonly impact = this.readImpact(this.data.impact);

  private readImpact(impact: Observable<string> | undefined) {
    return impact === undefined ? undefined : rxResource({ stream: () => impact });
  }
}
