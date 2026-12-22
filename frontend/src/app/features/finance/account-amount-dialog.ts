import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { form, FormField, hidden, maxLength, validate } from '@angular/forms/signals';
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
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { RialAmountInput } from '../../ui/rial-amount-input/rial-amount-input';
import { parseRialAmount, rialAmountError } from './account-labels';
import { accountRefusal, isAccountChanged, REASON_REQUIRED } from './server-errors';

/** What a one-amount write of a customer account needs. */
export interface AccountAmountDialogData {
  /** Exactly its button's name — the dialog's accessible name. */
  readonly title: string;
  readonly subtitle: string;
  /** The amount field's label, «مبلغ (ریال)» or «اعتبار اولیه (ريال)». */
  readonly amountLabel: string;
  /** What the field opens with. */
  readonly initialAmount: number;
  /** The opening credit may be zero; a move to credit may not. */
  readonly allowZero: boolean;
  /** Whether a required «دلیل» goes with it (the opening credit). */
  readonly withReason: boolean;
  readonly send: (amount: number, reason: string | null) => Observable<void>;
  readonly changed: () => void;
}

/**
 * Finance area 4's writes of one amount: «انتقال <receipt> به اعتبار» (opens with what the receipt
 * still has) and the System Admin's «ثبت اعتبار اولیه» (opens with the current one, with a required
 * «دلیل»). The amount is a text field (`inputmode="numeric"`) taking Persian or Latin digits, grouped
 * or not — a whole number of Rial, shown grouped in Persian digits as it is typed (`appRialAmount`).
 * Refusals and a stale version as `AccountReasonDialog`.
 */
@Component({
  selector: 'app-account-amount-dialog',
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
    RialAmountInput,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head [heading]="data.title" [subtitle]="data.subtitle" />

    <form
      [appRevealFormErrors]="amountForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content class="stack">
        @if (amountForm().errors().length) {
          <app-error-banner [message]="amountForm().errors()[0].message ?? ''" />
        }

        <mat-form-field appearance="outline">
          <mat-label>{{ data.amountLabel }}</mat-label>
          <input
            matInput
            type="text"
            inputmode="numeric"
            appRialAmount
            [formField]="amountForm.amount"
          />
          @if (amountForm.amount().touched() && amountForm.amount().errors().length) {
            <mat-error>{{ amountForm.amount().errors()[0].message }}</mat-error>
          }
        </mat-form-field>

        @if (data.withReason) {
          <mat-form-field appearance="outline">
            <mat-label>دلیل</mat-label>
            <textarea matInput rows="3" [formField]="amountForm.reason"></textarea>
            <mat-hint>حداکثر ۵۰۰ نویسه</mat-hint>
            @if (amountForm.reason().touched() && amountForm.reason().errors().length) {
              <mat-error>{{ amountForm.reason().errors()[0].message }}</mat-error>
            }
          </mat-form-field>
        }
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button
          matButton="filled"
          type="submit"
          [disabled]="amountForm().submitting() || overtaken()"
        >
          <mat-icon appIcon="check" />
          ثبت
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './proforma-move-dialog.scss',
})
export class AccountAmountDialog {
  private readonly dialogRef = inject(MatDialogRef<AccountAmountDialog, boolean>);
  protected readonly data = inject<AccountAmountDialogData>(MAT_DIALOG_DATA);

  protected readonly overtaken = signal(false);

  private readonly model = signal({
    amount: formatPersianNumber(this.data.initialAmount),
    reason: '',
  });
  protected readonly amountForm = form(this.model, (path) => {
    validate(path.amount, ({ value }) => {
      const message = rialAmountError(value(), { allowZero: this.data.allowZero });
      return message ? { kind: 'amount', message } : undefined;
    });
    hidden(path.reason, () => !this.data.withReason);
    validate(path.reason, ({ value }) =>
      value().trim() === '' ? { kind: 'required', message: REASON_REQUIRED } : undefined,
    );
    maxLength(path.reason, 500, { message: 'دلیل حداکثر ۵۰۰ نویسه است.' });
  });

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.amountForm, async () => {
      const { amount, reason } = this.model();
      try {
        await firstValueFrom(
          this.data.send(parseRialAmount(amount) ?? 0, this.data.withReason ? reason.trim() : null),
          { defaultValue: undefined },
        );
      } catch (error) {
        if (isAccountChanged(error)) {
          this.overtaken.set(true);
          this.data.changed();
        }
        const refusal = accountRefusal(error);
        return refusal.onReason && this.data.withReason
          ? [{ fieldTree: this.amountForm.reason, kind: 'server', message: refusal.message }]
          : [{ kind: 'server', message: refusal.message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }
}
