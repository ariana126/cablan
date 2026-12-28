import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { applyEach, form, FormField, maxLength, required, validate } from '@angular/forms/signals';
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

import { toIsoCalendarDate } from '../../core/date/calendar-date';
import { AppOpeningObligationInput } from '../../core/finance/customer-accounts-gateway';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { RialAmountInput } from '../../ui/rial-amount-input/rial-amount-input';
import { parseRialAmount, rialAmountError } from './account-labels';
import { accountRefusal, isAccountChanged, REASON_REQUIRED } from './server-errors';

const DUE_DATE = 'سررسید';

interface RowModel {
  readonly amount: string;
  readonly dueDate: Date | null;
}

const emptyRow = (): RowModel => ({ amount: '', dueDate: null });

/** What recording a customer's opening obligations needs. */
export interface OpeningObligationsDialogData {
  /** Exactly its button's name: the dialog's accessible name. */
  readonly title: string;
  readonly subtitle: string;
  readonly send: (rows: AppOpeningObligationInput[], reason: string) => Observable<void>;
  readonly changed: () => void;
}

/**
 * The System Admin's «ثبت تعهد اولیه»: what a customer owed from before finance's start date, one or
 * more amounts, each with its own due date, and one reason for all
 * (`docs/superpowers/specs/2026-12-28-finance-opening-obligations-design.md`).
 *
 * **The markup is a contract**: each row a `<fieldset>` named «ردیف N» holding «مبلغ (ریال)», the
 * picked date «سررسید» and, after the first, «حذف ردیف N»; «افزودن ردیف»; the live
 * «جمع: <amount> ریال»; the textarea «دلیل»; «انصراف» / «ثبت». Any day may be picked, since an old
 * debt may be overdue already. What a row or the reason lacks is said under its field; refusals and a
 * stale version as `AccountAmountDialog`. It can't be closed while it is sent: the page would miss the
 * answer. Closes with `true`.
 */
@Component({
  selector: 'app-opening-obligations-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    FormField,
    Icon,
    JalaliDatetimeField,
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
    <app-dialog-head
      [heading]="data.title"
      [subtitle]="data.subtitle"
      [closeDisabled]="openingForm().submitting()"
    />

    <form
      [appRevealFormErrors]="openingForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content>
        <!-- Its own element: Material lays the content itself out as a block, which drops the gaps. -->
        <div class="stack stack--tight">
          @if (openingForm().errors().length) {
            <app-error-banner [message]="openingForm().errors()[0].message ?? ''" />
          }

          @for (row of openingForm.rows; track $index; let index = $index) {
            <fieldset class="settlement-row">
              <legend class="settlement-row__title">ردیف {{ index + 1 }}</legend>

              <div class="settlement-row__fields">
                <mat-form-field appearance="outline">
                  <mat-label>مبلغ (ریال)</mat-label>
                  <input
                    matInput
                    type="text"
                    inputmode="numeric"
                    autocomplete="off"
                    appRialAmount
                    [formField]="row.amount"
                  />
                  @if (row.amount().touched() && row.amount().errors().length) {
                    <mat-error>{{ row.amount().errors()[0].message }}</mat-error>
                  }
                </mat-form-field>

                <app-jalali-datetime-field
                  class="settlement-row__date"
                  [field]="row.dueDate"
                  [dateLabel]="dueDateLabel"
                  [boundName]="dueDateLabel"
                  [withTime]="false"
                />
              </div>

              @if (index > 0) {
                <button
                  matButton
                  type="button"
                  class="button--small settlement-row__remove"
                  [attr.aria-label]="'حذف ردیف ' + (index + 1)"
                  (click)="removeRow(index)"
                >
                  <mat-icon appIcon="delete" />
                  حذف
                </button>
              }
            </fieldset>
          }

          <div>
            <button #addButton matButton="outlined" type="button" (click)="addRow()">
              <mat-icon appIcon="add" />
              افزودن ردیف
            </button>
          </div>

          <p class="opening-total" aria-live="polite">جمع: {{ total() }} ریال</p>

          <mat-form-field appearance="outline">
            <mat-label>دلیل</mat-label>
            <textarea matInput rows="3" [formField]="openingForm.reason"></textarea>
            <mat-hint>حداکثر ۵۰۰ نویسه</mat-hint>
            @if (openingForm.reason().touched() && openingForm.reason().errors().length) {
              <mat-error>{{ openingForm.reason().errors()[0].message }}</mat-error>
            }
          </mat-form-field>
        </div>
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close [disabled]="openingForm().submitting()">
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button
          matButton="filled"
          type="submit"
          [disabled]="openingForm().submitting() || overtaken()"
        >
          <mat-icon appIcon="check" />
          ثبت
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrls: ['./settlement-dialog.scss', './opening-obligations-dialog.scss'],
})
export class OpeningObligationsDialog {
  private readonly dialogRef = inject(MatDialogRef<OpeningObligationsDialog, boolean>);
  protected readonly data = inject<OpeningObligationsDialogData>(MAT_DIALOG_DATA);

  protected readonly dueDateLabel = DUE_DATE;

  /** Someone else wrote the account meanwhile: nothing more is sent from this dialog. */
  protected readonly overtaken = signal(false);

  private readonly addButton = viewChild('addButton', { read: ElementRef<HTMLButtonElement> });

  private readonly model = signal({ rows: [emptyRow()], reason: '' });

  protected readonly openingForm = form(this.model, (path) => {
    applyEach(path.rows, (row) => {
      validate(row.amount, ({ value }) => {
        const message = rialAmountError(value());
        return message ? { kind: 'amount', message } : undefined;
      });
      required(row.dueDate, { message: `${DUE_DATE} را انتخاب کنید.` });
    });
    validate(path.reason, ({ value }) =>
      value().trim() === '' ? { kind: 'required', message: REASON_REQUIRED } : undefined,
    );
    maxLength(path.reason, 500, { message: 'دلیل حداکثر ۵۰۰ نویسه است.' });
  });

  /** What is typed so far, Persian and grouped; a field not yet an amount counts as nothing. */
  protected readonly total = computed(() =>
    formatPersianNumber(
      this.model().rows.reduce((sum, row) => sum + (parseRialAmount(row.amount) || 0), 0),
    ),
  );

  protected addRow(): void {
    this.model.update((model) => ({ ...model, rows: [...model.rows, emptyRow()] }));
  }

  /** The row's button goes with it, so focus moves to «افزودن ردیف». */
  protected removeRow(index: number): void {
    this.model.update((model) => ({
      ...model,
      rows: model.rows.filter((_row, position) => position !== index),
    }));
    this.addButton()?.nativeElement.focus();
  }

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.openingForm, async () => {
      const { rows, reason } = this.model();
      const sent = rows.flatMap(({ amount, dueDate }): AppOpeningObligationInput[] =>
        dueDate === null
          ? []
          : [{ amount: parseRialAmount(amount) ?? 0, dueDate: toIsoCalendarDate(dueDate) }],
      );
      this.dialogRef.disableClose = true;
      try {
        await firstValueFrom(this.data.send(sent, reason.trim()), { defaultValue: undefined });
      } catch (error) {
        this.dialogRef.disableClose = false;
        if (isAccountChanged(error)) {
          this.overtaken.set(true);
          this.data.changed();
        }
        const refusal = accountRefusal(error);
        return refusal.onReason
          ? [{ fieldTree: this.openingForm.reason, kind: 'server', message: refusal.message }]
          : [{ kind: 'server', message: refusal.message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }
}
