import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { form, required, validate } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';

import { fromIsoCalendarDate, toIsoCalendarDate } from '../../core/date/calendar-date';
import { tehranToday } from '../../core/date/tehran-today';
import { AppProformaDetail, ProformasGateway } from '../../core/finance/proformas-gateway';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { MOVE_TITLES } from './proforma-labels';
import { isProformaStatusChanged, proformaMoveRefusal } from './server-errors';

const APPROVAL_DATE = 'تاریخ تأیید';

export interface ProformaApprovalDialogData {
  readonly proforma: AppProformaDetail;
  /** Someone else moved the pro-forma since the page read it: the page reads it again. */
  readonly statusChanged: () => void;
}

/**
 * «تأیید پیش‌فاکتور» (finance area 1): the customer accepted, so the pro-forma is approved on the
 * day they did — «تاریخ تأیید», the app's Jalali calendar without a clock, today by default
 * (design S2), its calendar closing days after today and before the pro-forma's own date; the
 * schema says why either is wrong should one get through. The bound name is the label itself, so
 * the calendar button reads «باز کردن تقویم تاریخ تأیید» (a locator asks for the textbox by exact
 * name, so the superstring is harmless here). «انصراف» / «ثبت».
 *
 * It sends the day picked (the Tehran day, ISO) and the status the page showed. Refusals —
 * expired (S9), a day out of bounds by the server's clock, a move no longer allowed — are the
 * dialog's alert, the dialog staying open; someone else's move (409 `proforma-status-changed`)
 * also tells the page to read it again and disables «ثبت». Closes with `true` once approved.
 */
@Component({
  selector: 'app-proforma-approval-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    Icon,
    JalaliDatetimeField,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatIcon,
    RevealFormErrors,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head [heading]="title" [subtitle]="'شماره ' + data.proforma.number" />

    <form
      [appRevealFormErrors]="approvalForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content class="stack">
        @if (approvalForm().errors().length) {
          <app-error-banner [message]="approvalForm().errors()[0].message ?? ''" />
        }

        <p class="move-dialog__intro">
          روزی را که مشتری پیش‌فاکتور را تأیید کرد انتخاب کنید؛ پیش‌فرض امروز است.
        </p>

        <app-jalali-datetime-field
          [field]="approvalForm.approvalDate"
          [dateLabel]="approvalDateLabel"
          [boundName]="approvalDateLabel"
          [withTime]="false"
          [notBefore]="proformaDate"
          [notAfter]="today"
        />
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button
          matButton="filled"
          type="submit"
          [disabled]="approvalForm().submitting() || overtaken()"
        >
          <mat-icon appIcon="check" />
          ثبت
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './proforma-move-dialog.scss',
})
export class ProformaApprovalDialog {
  private readonly dialogRef = inject(MatDialogRef<ProformaApprovalDialog, boolean>);
  protected readonly data = inject<ProformaApprovalDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ProformasGateway);

  protected readonly title = MOVE_TITLES.approve;
  protected readonly approvalDateLabel = APPROVAL_DATE;

  /** Today in Tehran, as a local midnight. A dialog lives minutes, so the day it opened on is today. */
  protected readonly today = tehranToday();
  protected readonly proformaDate = fromIsoCalendarDate(this.data.proforma.date);

  private readonly expectedStatus = this.data.proforma.status;

  protected readonly overtaken = signal(false);

  private readonly model = signal<{ approvalDate: Date | null }>({ approvalDate: this.today });
  protected readonly approvalForm = form(this.model, (path) => {
    required(path.approvalDate, { message: `${APPROVAL_DATE} را انتخاب کنید.` });
    validate(path.approvalDate, ({ value }) => {
      const day = value();
      if (day === null) {
        return undefined;
      }
      if (day.getTime() > tehranToday().getTime()) {
        return { kind: 'max', message: 'تاریخ تأیید نمی تواند بعد از امروز باشد.' };
      }
      if (this.proformaDate !== null && day.getTime() < this.proformaDate.getTime()) {
        return { kind: 'min', message: 'تاریخ تأیید نمی تواند قبل از تاریخ پیش‌فاکتور باشد.' };
      }
      return undefined;
    });
  });

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.approvalForm, async () => {
      const day = this.model().approvalDate;
      if (day === null) {
        return undefined;
      }
      try {
        await firstValueFrom(
          this.gateway.approve(
            this.data.proforma.reference,
            this.expectedStatus,
            toIsoCalendarDate(day),
          ),
          { defaultValue: undefined },
        );
      } catch (error) {
        if (isProformaStatusChanged(error)) {
          this.overtaken.set(true);
          this.data.statusChanged();
        }
        return [{ kind: 'server', message: proformaMoveRefusal(error).message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }
}
