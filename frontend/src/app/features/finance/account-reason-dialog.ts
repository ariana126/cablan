import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { form, FormField, maxLength, validate } from '@angular/forms/signals';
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
import { firstValueFrom, Observable } from 'rxjs';

import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { accountRefusal, isReturnStale, REASON_REQUIRED } from './server-errors';

/** What a reason-only write of a customer account needs: its title, and how it is sent. */
export interface AccountReasonDialogData {
  /** The dialog's accessible name: on the account's page, exactly its button's. */
  readonly title: string;
  /** What is written on: «حساب مشتری <name> (<detail code>)», or the receipt. */
  readonly subtitle: string;
  /** One sentence on what the write does. */
  readonly intro: string;
  /** The write, the reason trimmed; it carries the account's detail code and the version seen. */
  readonly send: (reason: string) => Observable<void>;
  /** Which refusals mean the write was overtaken; `isReturnStale` unless given. */
  readonly isStale?: (error: unknown) => boolean;
  /** The write was overtaken: the page reads again. */
  readonly changed: () => void;
}

/**
 * Finance area 4's writes that take a reason alone — the three undos («برگشت <settlement>») — area 5's
 * two decisions on a bounced cheque, the undo of a return's decision (area 7), and the triage of a
 * receipt («دریافت پرداخت»). Titled by `app-dialog-head`, one required textarea «دلیل» (≤ 500, spaces
 * are blank), «انصراف» / «ثبت». A refusal is the dialog's alert (a missing reason the field's error);
 * a write already overtaken (a stale version, something undone already) also has the page read again
 * and disables «ثبت». Closes with `true` once written, and can't be closed while it is sent: the page
 * would miss the answer.
 */
@Component({
  selector: 'app-account-reason-dialog',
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
    RevealFormErrors,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head
      [heading]="data.title"
      [subtitle]="data.subtitle"
      [closeDisabled]="reasonForm().submitting()"
    />

    <form
      [appRevealFormErrors]="reasonForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content class="stack">
        @if (reasonForm().errors().length) {
          <app-error-banner [message]="reasonForm().errors()[0].message ?? ''" />
        }

        <p class="move-dialog__intro">{{ data.intro }}</p>

        <mat-form-field appearance="outline">
          <mat-label>دلیل</mat-label>
          <textarea matInput rows="4" [formField]="reasonForm.reason"></textarea>
          <mat-hint>حداکثر ۵۰۰ نویسه</mat-hint>
          @if (reasonForm.reason().touched() && reasonForm.reason().errors().length) {
            <mat-error>{{ reasonForm.reason().errors()[0].message }}</mat-error>
          }
        </mat-form-field>
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close [disabled]="reasonForm().submitting()">
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button
          matButton="filled"
          type="submit"
          [disabled]="reasonForm().submitting() || overtaken()"
        >
          <mat-icon appIcon="check" />
          ثبت
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './proforma-move-dialog.scss',
})
export class AccountReasonDialog {
  private readonly dialogRef = inject(MatDialogRef<AccountReasonDialog, boolean>);
  protected readonly data = inject<AccountReasonDialogData>(MAT_DIALOG_DATA);

  /** Someone else wrote the account meanwhile: nothing more is sent from this dialog. */
  protected readonly overtaken = signal(false);

  private readonly model = signal({ reason: '' });
  protected readonly reasonForm = form(this.model, (path) => {
    validate(path.reason, ({ value }) =>
      value().trim() === '' ? { kind: 'required', message: REASON_REQUIRED } : undefined,
    );
    maxLength(path.reason, 500, { message: 'دلیل حداکثر ۵۰۰ نویسه است.' });
  });

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.reasonForm, async () => {
      this.dialogRef.disableClose = true;
      try {
        await firstValueFrom(this.data.send(this.model().reason.trim()), {
          defaultValue: undefined,
        });
      } catch (error) {
        this.dialogRef.disableClose = false;
        if ((this.data.isStale ?? isReturnStale)(error)) {
          this.overtaken.set(true);
          this.data.changed();
        }
        const refusal = accountRefusal(error);
        return refusal.onReason
          ? [{ fieldTree: this.reasonForm.reason, kind: 'server', message: refusal.message }]
          : [{ kind: 'server', message: refusal.message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }
}
