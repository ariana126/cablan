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

import { InvoicesGateway } from '../../core/finance/invoices-gateway';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { InvoiceTermsDialogData } from './invoice-terms-dialog';
import { INVOICE_DIALOG_TITLES, salesInvoiceSubtitle } from './sales-invoice-labels';
import {
  invoiceTermsRefusal,
  isInvoiceStale,
  isObligationSettled,
  REASON_REQUIRED,
} from './server-errors';

/**
 * «حذف شرایط تسویه» (finance area 3b): takes an invoice's terms out of force and its obligations out
 * of the totals, history kept. One required textarea «دلیل» (≤ 500, spaces are blank), «انصراف» /
 * «ثبت». A refusal is the dialog's alert; when the invoice changed meanwhile the page reads it again
 * and nothing more is sent; when something was paid meanwhile it reads it again too, but «ثبت» stays.
 * Closes with `true` once removed.
 */
@Component({
  selector: 'app-invoice-remove-terms-dialog',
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
    <app-dialog-head [heading]="title" [subtitle]="subtitle" />

    <form
      [appRevealFormErrors]="reasonForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content>
        <!-- Its own element: Material lays the content itself out as a block, which drops the gaps. -->
        <div class="stack">
          @if (reasonForm().errors().length) {
            <app-error-banner [message]="reasonForm().errors()[0].message ?? ''" />
          }

          <p class="move-dialog__intro">
            تعهدات فعال این فاکتور از محاسبه خارج می‌شود و فاکتور دوباره بدون شرایط تسویه می‌ماند.
          </p>

          <mat-form-field appearance="outline">
            <mat-label>دلیل</mat-label>
            <textarea matInput rows="4" [formField]="reasonForm.reason"></textarea>
            <mat-hint>حداکثر ۵۰۰ نویسه</mat-hint>
            @if (reasonForm.reason().touched() && reasonForm.reason().errors().length) {
              <mat-error>{{ reasonForm.reason().errors()[0].message }}</mat-error>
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
export class InvoiceRemoveTermsDialog {
  private readonly dialogRef = inject(MatDialogRef<InvoiceRemoveTermsDialog, boolean>);
  private readonly data = inject<InvoiceTermsDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(InvoicesGateway);

  protected readonly title = INVOICE_DIALOG_TITLES.remove;
  protected readonly subtitle = salesInvoiceSubtitle(this.data.invoice);

  /** The invoice changed meanwhile: nothing more is sent from this dialog. */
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
      const { reference, version } = this.data.invoice;
      try {
        await firstValueFrom(
          this.gateway.removeTerms(reference, version, this.model().reason.trim()),
          { defaultValue: undefined },
        );
      } catch (error) {
        if (isInvoiceStale(error)) {
          this.overtaken.set(true);
          this.data.changed();
        } else if (isObligationSettled(error)) {
          this.data.changed();
        }
        const refusal = invoiceTermsRefusal(error);
        return refusal.onReason
          ? [{ fieldTree: this.reasonForm.reason, kind: 'server', message: refusal.message }]
          : [{ kind: 'server', message: refusal.message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }
}
