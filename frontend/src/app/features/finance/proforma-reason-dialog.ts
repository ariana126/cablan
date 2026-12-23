import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { form, FormField, maxLength, required, validate } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';

import {
  AppEnding,
  AppProformaDetail,
  AppProformaReasonMove,
  ProformasGateway,
} from '../../core/finance/proformas-gateway';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { ProformaEndingSummary } from './proforma-ending-summary';
import { MOVE_TITLES } from './proforma-labels';
import { isProformaMoveStale, proformaMoveRefusal, REASON_REQUIRED } from './server-errors';

/** The API's cap on a reason (pinned contract: trimmed, 1–500 characters). */
const REASON_MAX_LENGTH = 500;

export interface ProformaReasonDialogData {
  readonly proforma: AppProformaDetail;
  readonly move: AppProformaReasonMove;
  /** The pro-forma is no longer as the page showed it: the page reads it again. */
  readonly statusChanged: () => void;
}

/**
 * Every move of a pro-forma but an approval — step back, void, close, reopen (finance area 1) —
 * asks why. Titled by the move («ابطال پیش‌فاکتور», …: `app-dialog-head`, so that is the dialog's
 * accessible name), one textarea «دلیل» (required in substance: a run of spaces is as blank as
 * nothing, here as on the API), «انصراف» / «ثبت». It sends the status the page showed as
 * `expectedStatus`, so a move someone else made meanwhile is refused rather than overwritten.
 *
 * A void or a close first says what it does to the prepayment (`ProformaEndingSummary`, finance area
 * 7b) and sends those two amounts back, so money that moved meanwhile is never freed unseen.
 *
 * A refusal is the dialog's alert and the dialog stays open, the reason kept; a missing reason is
 * the field's error. When the pro-forma is no longer as the page showed it (`isProformaMoveStale`) it
 * says so, drops the old figures, tells the page to read it again and disables «ثبت»: the move it was
 * about to make may not even be offered any more. Closes with `true` once the move is taken.
 */
@Component({
  selector: 'app-proforma-reason-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    FormField,
    Icon,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatError,
    MatFormField,
    MatHint,
    MatIcon,
    MatInput,
    MatLabel,
    ProformaEndingSummary,
    RevealFormErrors,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head [heading]="title" [subtitle]="'شماره ' + data.proforma.number" />

    <form
      [appRevealFormErrors]="moveForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content>
        <!-- Inside, not on it: Material sets the content's own display. -->
        <div class="stack">
          @if (moveForm().errors().length) {
            <app-error-banner [message]="moveForm().errors()[0].message ?? ''" />
          }

          @if (!overtaken()) {
            <app-proforma-ending-summary [ending]="ending" />
          }

          <mat-form-field appearance="outline">
            <mat-label>دلیل</mat-label>
            <textarea matInput rows="4" [formField]="moveForm.reason"></textarea>
            <mat-hint>حداکثر ۵۰۰ نویسه</mat-hint>
            @if (moveForm.reason().touched() && moveForm.reason().errors().length) {
              <mat-error>{{ moveForm.reason().errors()[0].message }}</mat-error>
            }
          </mat-form-field>
        </div>
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button
          matButton="filled"
          type="submit"
          [disabled]="moveForm().submitting() || overtaken()"
        >
          <mat-icon appIcon="check" />
          ثبت
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './proforma-move-dialog.scss',
})
export class ProformaReasonDialog {
  private readonly dialogRef = inject(MatDialogRef<ProformaReasonDialog, boolean>);
  protected readonly data = inject<ProformaReasonDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ProformasGateway);

  protected readonly title = MOVE_TITLES[this.data.move];

  /** The status the page showed when the dialog opened — what the move expects to find. */
  private readonly expectedStatus = this.data.proforma.status;

  /** What the page showed a void or a close to do; no other move ends the pro-forma. */
  protected readonly ending = endingOf(this.data);

  /** The pro-forma changed meanwhile: nothing more is sent from this dialog. */
  protected readonly overtaken = signal(false);

  private readonly model = signal({ reason: '' });
  protected readonly moveForm = form(this.model, (path) => {
    required(path.reason, { message: REASON_REQUIRED });
    validate(path.reason, ({ value }) =>
      value() !== '' && value().trim() === ''
        ? { kind: 'required', message: REASON_REQUIRED }
        : undefined,
    );
    maxLength(path.reason, REASON_MAX_LENGTH, {
      message: 'دلیل حداکثر ۵۰۰ نویسه است.',
    });
  });

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.moveForm, async () => {
      try {
        await firstValueFrom(
          this.gateway.moveWithReason(
            this.data.proforma.reference,
            this.data.move,
            this.expectedStatus,
            this.model().reason.trim(),
            this.ending,
          ),
          { defaultValue: undefined },
        );
      } catch (error) {
        if (isProformaMoveStale(error)) {
          this.overtaken.set(true);
          this.data.statusChanged();
        }
        const refusal = proformaMoveRefusal(error);
        return refusal.onReason
          ? [{ fieldTree: this.moveForm.reason, kind: 'server', message: refusal.message }]
          : [{ kind: 'server', message: refusal.message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }
}

function endingOf({ proforma, move }: ProformaReasonDialogData): AppEnding | null {
  return move === 'void' || move === 'close' ? proforma.endings[move] : null;
}
