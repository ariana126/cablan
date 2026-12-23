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
  AppProformaDetail,
  AppProformaLink,
  ProformasGateway,
} from '../../core/finance/proformas-gateway';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { unlinkTitle } from './link-labels';
import { linkRefusal, linkStaleness, REASON_REQUIRED } from './server-errors';

export interface ProformaUnlinkDialogData {
  /** The page's pro-forma, whichever side of the link it is. */
  readonly proforma: AppProformaDetail;
  readonly link: AppProformaLink;
  /** The link is no longer as the page showed it: the page reads the pro-forma again. */
  readonly changed: () => void;
}

/**
 * «حذف پیوند <n>» (finance area 7b, design §5.4): removing a link takes a reason, and brings back no
 * status and no money, which the dialog says. It is sent to the link's `holder` with
 * `holderVersion`, from either page. A stale link (`linkStaleness`) has the page read it again and
 * disables «ثبت». Closes with `true`.
 */
@Component({
  selector: 'app-proforma-unlink-dialog',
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
      [appRevealFormErrors]="unlinkForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content>
        <!-- Inside, not on it: Material sets the content's own display. -->
        <div class="stack">
          @if (unlinkForm().errors().length) {
            <app-error-banner [message]="unlinkForm().errors()[0].message ?? ''" />
          }

          <p class="move-dialog__intro">
            حذف پیوند هیچ وضعیت یا مبلغی را برنمی گرداند.
            @if (data.link.kind === 'replacement') {
              پس از آن، پیش‌فاکتور قبلی را در صورت نیاز می توان بازگشایی کرد.
            }
          </p>

          <mat-form-field appearance="outline">
            <mat-label>دلیل</mat-label>
            <textarea matInput rows="4" [formField]="unlinkForm.reason"></textarea>
            <mat-hint>حداکثر ۵۰۰ نویسه</mat-hint>
            @if (unlinkForm.reason().touched() && unlinkForm.reason().errors().length) {
              <mat-error>{{ unlinkForm.reason().errors()[0].message }}</mat-error>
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
          [disabled]="unlinkForm().submitting() || overtaken()"
        >
          <mat-icon appIcon="check" />
          ثبت
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './proforma-move-dialog.scss',
})
export class ProformaUnlinkDialog {
  private readonly dialogRef = inject(MatDialogRef<ProformaUnlinkDialog, boolean>);
  protected readonly data = inject<ProformaUnlinkDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ProformasGateway);

  protected readonly title = unlinkTitle(this.data.link);

  /** The link is not as it was shown: nothing more is sent from this dialog. */
  protected readonly overtaken = signal(false);

  private readonly model = signal({ reason: '' });
  protected readonly unlinkForm = form(this.model, (path) => {
    required(path.reason, { message: REASON_REQUIRED });
    validate(path.reason, ({ value }) =>
      value() !== '' && value().trim() === ''
        ? { kind: 'required', message: REASON_REQUIRED }
        : undefined,
    );
    maxLength(path.reason, 500, { message: 'دلیل حداکثر ۵۰۰ نویسه است.' });
  });

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.unlinkForm, async () => {
      const { holder, holderVersion } = this.data.link;
      try {
        await firstValueFrom(
          this.gateway.removeLink(holder, holderVersion, this.model().reason.trim()),
          { defaultValue: undefined },
        );
      } catch (error) {
        if (linkStaleness(error) !== undefined) {
          this.overtaken.set(true);
          this.data.changed();
        }
        const refusal = linkRefusal(error);
        return refusal.onReason
          ? [{ fieldTree: this.unlinkForm.reason, kind: 'server', message: refusal.message }]
          : [{ kind: 'server', message: refusal.message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }
}
