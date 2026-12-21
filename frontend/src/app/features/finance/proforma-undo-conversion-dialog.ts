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
import { firstValueFrom } from 'rxjs';

import { ProformasGateway } from '../../core/finance/proformas-gateway';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { undoTitle } from './invoice-labels';
import { ProformaInvoiceDialogData } from './proforma-conversion-dialog';
import { conversionRefusal, isProformaChanged, REASON_REQUIRED } from './server-errors';

/**
 * «برگشت تبدیل فاکتور <number>» (finance area 3, design §5.5): the invoice's conversion undone, its
 * firm obligations taken out and its forecasts given back. Titled by `app-dialog-head` (its
 * accessible name), one required textarea «دلیل» (a run of spaces is as blank as nothing),
 * «انصراف» / «ثبت». It sends the `version` the page read: when someone else wrote the pro-forma
 * meanwhile (409 `proforma-changed`) it says so, has the page read it again and sends no more. Any
 * other refusal is the dialog's alert; a missing reason the field's error. Closes with `true` once
 * undone.
 */
@Component({
  selector: 'app-proforma-undo-conversion-dialog',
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
    <app-dialog-head [heading]="title" [subtitle]="'پیش‌فاکتور ' + data.proforma.number" />

    <form
      [appRevealFormErrors]="undoForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content class="stack">
        @if (undoForm().errors().length) {
          <app-error-banner [message]="undoForm().errors()[0].message ?? ''" />
        }

        <p class="move-dialog__intro">
          تعهدهای قطعی این فاکتور از محاسبه خارج و پیش‌بینی‌هایی که کم شده بود برگردانده می‌شود؛ هیچ
          تعهدی پاک نمی‌شود.
        </p>

        <mat-form-field appearance="outline">
          <mat-label>دلیل</mat-label>
          <textarea matInput rows="4" [formField]="undoForm.reason"></textarea>
          <mat-hint>حداکثر ۵۰۰ نویسه</mat-hint>
          @if (undoForm.reason().touched() && undoForm.reason().errors().length) {
            <mat-error>{{ undoForm.reason().errors()[0].message }}</mat-error>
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
          [disabled]="undoForm().submitting() || overtaken()"
        >
          <mat-icon appIcon="check" />
          ثبت
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './proforma-move-dialog.scss',
})
export class ProformaUndoConversionDialog {
  private readonly dialogRef = inject(MatDialogRef<ProformaUndoConversionDialog, boolean>);
  protected readonly data = inject<ProformaInvoiceDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ProformasGateway);

  protected readonly title = undoTitle(this.data.invoice);

  /** Someone else wrote the pro-forma meanwhile: nothing more is sent from this dialog. */
  protected readonly overtaken = signal(false);

  private readonly model = signal({ reason: '' });
  protected readonly undoForm = form(this.model, (path) => {
    validate(path.reason, ({ value }) =>
      value().trim() === '' ? { kind: 'required', message: REASON_REQUIRED } : undefined,
    );
    maxLength(path.reason, 500, { message: 'دلیل حداکثر ۵۰۰ نویسه است.' });
  });

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.undoForm, async () => {
      try {
        await firstValueFrom(
          this.gateway.undoConversion(
            this.data.proforma.reference,
            this.data.invoice.reference,
            this.data.proforma.version,
            this.model().reason.trim(),
          ),
          { defaultValue: undefined },
        );
      } catch (error) {
        if (isProformaChanged(error)) {
          this.overtaken.set(true);
          this.data.changed();
        }
        const refusal = conversionRefusal(error);
        return refusal.onReason
          ? [{ fieldTree: this.undoForm.reason, kind: 'server', message: refusal.message }]
          : [{ kind: 'server', message: refusal.message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }
}
