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
import { accountRefusal, isAccountChanged, REASON_REQUIRED } from './server-errors';

/** What a reason-only write of a customer account needs: its title, and how it is sent. */
export interface AccountReasonDialogData {
  /** Exactly its button's name — the dialog's accessible name. */
  readonly title: string;
  /** The account, «حساب مشتری <name> (<detail code>)». */
  readonly subtitle: string;
  /** One sentence on what the write does. */
  readonly intro: string;
  /** The write, the reason trimmed; it carries the account's detail code and the version seen. */
  readonly send: (reason: string) => Observable<void>;
  /** Someone else wrote the account meanwhile: the page reads it again. */
  readonly changed: () => void;
}

/**
 * Finance area 4's writes that take a reason alone — the three undos («برگشت <settlement>»),
 * setting a receipt aside and bringing it back. Titled by `app-dialog-head`, one required textarea
 * «دلیل» (≤ 500, spaces are blank), «انصراف» / «ثبت». A refusal is the dialog's alert (a missing
 * reason the field's error); a stale version (409 `customer-account-changed`) also has the page read
 * the account again and disables «ثبت». Closes with `true` once written.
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
    <app-dialog-head [heading]="data.title" [subtitle]="data.subtitle" />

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
        <button matButton type="button" mat-dialog-close>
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
      try {
        await firstValueFrom(this.data.send(this.model().reason.trim()), {
          defaultValue: undefined,
        });
      } catch (error) {
        if (isAccountChanged(error)) {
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
